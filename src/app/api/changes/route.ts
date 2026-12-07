import { hasValidSourceQuery } from '@/lib/dataSourceRegistry';
/**
 * Public Changes API - paginated list of PolicyChange rows.
 *
 * GET /api/changes?industry=&risk=&company=&kpi=&from=&to=&q=&page=&pageSize=
 *
 * This is the backbone of the /timeline page and powers the "git log of
 * tech policy" view. Returns a NARROW payload: company/policy metadata +
 * AI summary fields, but NOT the heavy `diff` or `currentText` (those are
 * fetched on-demand by /change/[id]).
 *
 * Filters (v3.0):
 *  - industry: one of the 6 known industries
 *  - risk: Low | Medium | High
 *  - company: UUID of a specific company
 *  - kpi: one of the 15 KPI field names (filters out "Not assessed")
 *  - from/to: ISO date strings for date-range filtering on createdAt
 *  - q: free-text search (min 3 chars) across summaries, TL;DR, and diff
 *
 * Security:
 *  - Public (no auth), these are public policy analyses.
 *  - Rate limited (60/min/IP) to prevent dataset scraping.
 *  - Prisma-parameterized queries (no injection).
 *  - All inputs validated + clamped against whitelists.
 */
import { parseDocumentTypes, documentTypeWhere } from '@/lib/documentScope';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { rateLimit } from '@/lib/rateLimit';
import { publicChangeWhere } from '@/lib/publicDataGate';
import { classificationSnapshotSelect, withChangeClassification } from '@/lib/changeClassification';

import { previousPublicAssessment, publishedAssessmentFilter } from '@/lib/publicAssessment';

const VALID_RISKS = new Set(['Low', 'Medium', 'High']);
const VALID_INDUSTRIES = new Set([
  'Tech Giant',
  'FinTech',
  'Social Media',
  'E-Commerce',
  'AI Provider',
  'Cloud/SaaS',
  'Consumer Goods',
]);

/** Whitelisted KPI field names on PolicyChange (prevents arbitrary field access). */
const VALID_KPI_FIELDS = new Set([
  // Privacy & Data Protection
  'kpiDataCollection',
  'kpiThirdPartySharing',
  'kpiDataRetention',
  'kpiRightToDeletion',
  'kpiCrossBorderTransfer',
  // AI Governance
  'kpiAiTrainingOptOut',
  'kpiAiOutputOwnership',
  'kpiAlgoTransparency',
  'kpiAutomatedDecision',
  'kpiAiBiasFairness',
  // Ethics & Corporate Governance
  'kpiConsentMechanism',
  'kpiRegulatoryCompliance',
  'kpiBreachNotification',
  'kpiIndependentAudit',
  'kpiContentModeration',
]);

const MAX_PAGE_SIZE = 50;
const DEFAULT_PAGE_SIZE = 20;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validDay(value: string | null) {
  if (value === null) return true;
  if (!ISO_DATE_RE.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function positiveInteger(value: string | null, fallback: number, max: number) {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value) || value.length > 10) return null;
  const parsed = Number(value);
  return parsed > 0 && parsed <= max ? parsed : null;
}

export async function GET(request: NextRequest) {
  // Rate limit: public listing, same bucket as other public GETs.
  const limited = rateLimit(request, { intervalMs: 60_000, max: 60, name: 'public-changes' });
  if (limited) return limited;
  if (!hasValidSourceQuery('marketPulse', request.nextUrl.searchParams)) {
    return NextResponse.json({ error: 'Unknown or repeated query parameter.' }, { status: 400 });
  }

  try {
    const documentTypes = parseDocumentTypes(request.nextUrl.searchParams.get('documents'));
    if (!documentTypes) return NextResponse.json({ error: 'Invalid document types.' }, { status: 400 });
    const { searchParams } = new URL(request.url);

    // --- Parse + validate filters ---
    const industry = searchParams.get('industry');
    const risk = searchParams.get('risk');
    const companyId = searchParams.get('company');
    const kpi = searchParams.get('kpi');
    const fromDate = searchParams.get('from');
    const toDate = searchParams.get('to');
    const query = searchParams.get('q')?.trim();
    const pageSize = positiveInteger(searchParams.get('pageSize'), DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    const page = positiveInteger(searchParams.get('page'), 1, 2_147_483_647);
    const badEnum = (risk !== null && !VALID_RISKS.has(risk)) || (industry !== null && !VALID_INDUSTRIES.has(industry))
      || (kpi !== null && !VALID_KPI_FIELDS.has(kpi));
    if (badEnum || !page || !pageSize
      || (page - 1) * pageSize > 2_147_483_647 || !validDay(fromDate) || !validDay(toDate)
      || (fromDate && toDate && fromDate > toDate)
      || (query !== undefined && (query.length < 3 || query.length > 200))
      || (companyId !== null && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(companyId))) {
      return NextResponse.json({ error: 'Invalid change filters.' }, { status: 400 });
    }

    // Build the where clause
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const where: Record<string, any> = { policy: documentTypeWhere(documentTypes) };

    if (industry) {
      where.policy = { ...where.policy, company: { industry } };
    }
    if (risk) {
      where.overallRisk = risk;
    }
    // Validate companyId as UUID to avoid junk queries
    if (companyId) {
      where.policy = { ...(where.policy as object), companyId };
    }

    // KPI filter: only allow whitelisted field names, exclude "Not assessed"
    if (kpi) {
      where[kpi] = { not: 'Not assessed' };
    }

    // Date range filter (ISO format: YYYY-MM-DD)
    if (fromDate || toDate) {
      where.createdAt = {
        ...(fromDate ? { gte: new Date(fromDate) } : {}),
        ...(toDate ? { lte: new Date(toDate + 'T23:59:59.999Z') } : {}),
      };
    }

    if (query) {
      where.OR = [
        { tldrEn: { contains: query } },
        { tldrIt: { contains: query } },
        { aiSummaryEn: { contains: query } },
        { aiSummaryIt: { contains: query } },
        { diff: { contains: query } },
      ];
    }

    const asOf = new Date();
    const gatedWhere = publicChangeWhere({ ...where, ...publishedAssessmentFilter(asOf) });

    // --- Query: count + paginated rows in parallel ---
    const [total, changes] = await Promise.all([
      db.policyChange.count({ where: gatedWhere as never }),
      db.policyChange.findMany({
        where: gatedWhere as never,
        // NARROW select: metadata + AI summary, NOT diff/currentText
        select: {
          id: true,
          policyId: true,
          oldSnapshot: { select: classificationSnapshotSelect },
          newSnapshot: { select: classificationSnapshotSelect },
          overallRisk: true,
          overallScore: true,
          tldrEn: true,
          tldrIt: true,
          aiSummaryEn: true,
          aiSummaryIt: true,
          riskReasonsJson: true,
          keyPointsJson: true,
          createdAt: true,
          policy: {
            select: {
              id: true,
              name: true,
              type: true,
              url: true,
              jurisdiction: true,
              company: {
                select: {
                  id: true,
                  name: true,
                  industry: true,
                  logo: true,
                  slug: true,
                },
              },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const predecessors = await db.$transaction(changes.map(change =>
      previousPublicAssessment(change.policyId, change.createdAt, asOf)));
    const rows = changes.map((change, index) => {
      const previous = predecessors[index];
      return {
        ...withChangeClassification(change),
        previousPublicChangeId: previous?.id ?? null,
        scoreDelta: previous ? change.overallScore - previous.overallScore : null,
      };
    });

    return NextResponse.json(
      {
        changes: rows,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      {
        status: 200,
        headers: {
          // Public cache: 1 min client, 5 min CDN. Timeline data changes only
          // when the cron runs (every few hours), so this is safe.
          'Cache-Control': 'public, max-age=60, s-maxage=300',
        },
      }
    );
  } catch (error) {
    console.error('[Changes API] Error:', error);
    return NextResponse.json(
      { error: 'Internal server error.' },
      { status: 500 }
    );
  }
}
