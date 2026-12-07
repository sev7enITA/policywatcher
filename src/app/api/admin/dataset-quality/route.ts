import { riskFromScore } from '@/lib/riskScale';
/**
 * Admin Dataset Quality API
 *
 * GET /api/admin/dataset-quality
 *
 * Read-only quality gate for the PolicyWatcher dataset. It checks entity
 * coverage, URL hygiene, hash/snapshot integrity, AI analysis completeness,
 * KPI coverage, regional impact coverage, freshness, and subscriber hygiene.
 * Accessible by both admin and auditor roles.
 */

import { createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { readBoundedJsonObject } from '@/lib/requestBody';
import {
  SUBSCRIBER_FREQUENCIES,
  SUBSCRIBER_INDUSTRIES,
  SUBSCRIBER_REGIONS,
  normalizePreferenceValue,
  isValidSubscriberEmail,
} from '@/lib/subscriberPreferences';
import { DATA_STATUSES, isDataStatus, normalizeDataStatus } from '@/lib/policyConfidence';
import { isSeededIngestionMethod } from '@/lib/publicDataGate';
import {
  calculateDatasetQualityScore,
  hasFreshLiveCheck,
  LIVE_CHECK_MAX_AGE_HOURS,
  isCompleteRegionalImpact,
  newestTimestampedRecord,
} from '@/lib/datasetQuality';

const KPI_FIELDS = [
  'kpiDataCollection',
  'kpiThirdPartySharing',
  'kpiDataRetention',
  'kpiRightToDeletion',
  'kpiCrossBorderTransfer',
  'kpiAiTrainingOptOut',
  'kpiAiOutputOwnership',
  'kpiAlgoTransparency',
  'kpiAutomatedDecision',
  'kpiAiBiasFairness',
  'kpiConsentMechanism',
  'kpiRegulatoryCompliance',
  'kpiBreachNotification',
  'kpiIndependentAudit',
  'kpiContentModeration',
] as const;

const EXPECTED_REGION_IMPACTS = [
  ['EU', 'Individual'],
  ['EU', 'Enterprise'],
  ['US', 'Individual'],
  ['US', 'Enterprise'],
  ['Global', 'Individual'],
  ['Global', 'Enterprise'],
] as const;

const VALID_RISKS = new Set(['Low', 'Medium', 'High']);
const VALID_DATA_STATUSES = new Set<string>(DATA_STATUSES);
const VALID_SUBSCRIBER_REGIONS = new Set<string>(SUBSCRIBER_REGIONS);
const VALID_SUBSCRIBER_INDUSTRIES = new Set<string>(SUBSCRIBER_INDUSTRIES);
const VALID_FREQUENCIES = new Set<string>(SUBSCRIBER_FREQUENCIES);
const MAX_ISSUES_RETURNED = 250;

type Severity = 'critical' | 'warning' | 'info';
type GateStatus = 'pass' | 'warn' | 'fail';
type IssueReviewStatus = 'open' | 'reviewed' | 'ignored';

interface DatasetIssue {
  id: string;
  issueKey: string;
  severity: Severity;
  area: string;
  entityType: 'company' | 'policy' | 'snapshot' | 'change' | 'subscriber' | 'system';
  entityId?: string;
  companyName?: string;
  policyName?: string;
  label: string;
  detail: string;
  action: string;
  reviewStatus: IssueReviewStatus;
  reviewReason?: string | null;
  reviewedByRole?: string | null;
  reviewedAt?: string | null;
}

interface GateCheck {
  id: string;
  label: string;
  status: GateStatus;
  passed: number;
  total: number;
  detail: string;
}

function hashText(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function stableIssueKey(issue: Omit<DatasetIssue, 'id' | 'issueKey' | 'severity' | 'reviewStatus' | 'reviewReason' | 'reviewedByRole' | 'reviewedAt'>): string {
  return createHash('sha256')
    .update(JSON.stringify([
      issue.area,
      issue.entityType,
      issue.entityId || '',
      issue.companyName || '',
      issue.policyName || '',
      issue.label,
      issue.detail,
      issue.action,
    ]))
    .digest('hex')
    .slice(0, 24);
}

function isIssueReviewStatus(value: unknown): value is IssueReviewStatus {
  return value === 'open' || value === 'reviewed' || value === 'ignored';
}

function cleanText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
}

function expectedRisk(score: number): string {
  return riskFromScore(score);
}

function parseJsonArray(value: string | null): { valid: boolean; count: number } {
  if (!value) return { valid: false, count: 0 };
  try {
    const parsed = JSON.parse(value) as unknown;
    return { valid: Array.isArray(parsed), count: Array.isArray(parsed) ? parsed.length : 0 };
  } catch {
    return { valid: false, count: 0 };
  }
}

function gateStatus(passed: number, total: number): GateStatus {
  if (total === 0) return 'fail';
  if (passed === total) return 'pass';
  return passed / total >= 0.8 ? 'warn' : 'fail';
}

function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    return true;
  }
  if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
    return true;
  }
  const parts = host.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part))) return false;
  const [a, b] = parts;
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

function normalizePolicyUrl(rawUrl: string): { normalized?: string; reason?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { reason: 'Only HTTP(S) URLs can be monitored.' };
    }
    if (parsed.username || parsed.password) {
      return { reason: 'Policy URL contains credentials.' };
    }
    if (isPrivateHostname(parsed.hostname)) {
      return { reason: 'Policy URL targets a private or local hostname.' };
    }
    // Fragments scope distinct policy sections; paths can be case-sensitive.
    return { normalized: parsed.href };
  } catch {
    return { reason: 'Policy URL is not parseable.' };
  }
}

function sourceFitWarning(rawUrl: string, jurisdiction: string): { label: string; detail: string; action: string } | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const pathSegments = parsed.pathname.toLowerCase().split('/').filter(Boolean);
    const query = parsed.searchParams.toString().toLowerCase();
    const hasItalianLocale =
      host.endsWith('.it') ||
      pathSegments.includes('it') ||
      pathSegments.includes('it-it') ||
      query.includes('locale.x=it') ||
      query.includes('locale=it');
    const regionalSegments = new Set([
      'au', 'br', 'ca', 'de', 'es', 'fr', 'gb', 'ie', 'it', 'jp', 'kr', 'lu', 'mx', 'nl', 'uk', 'us',
      'en-au', 'en-ca', 'en-gb', 'en-ie', 'en-it', 'en-lu', 'it-it',
    ]);
    const hasRegionalPath = pathSegments.some((segment) => regionalSegments.has(segment));

    if (jurisdiction === 'Global' && hasRegionalPath) {
      return {
        label: 'Global source uses a regional URL',
        detail: 'A Global policy should point to the provider\'s canonical English/global source where available, not a localized market page.',
        action: 'Replace with the canonical global English policy URL or reclassify the policy jurisdiction.',
      };
    }

    if ((jurisdiction === 'EU' || jurisdiction === 'US') && hasItalianLocale) {
      return {
        label: 'Localized source for market-level policy',
        detail: `The ${jurisdiction} source URL appears to be Italian-localized. Localized pages can diverge from the primary legal source used for analysis.`,
        action: jurisdiction === 'EU'
          ? 'Prefer the provider English EU/EEA policy source, then use localized URLs only as secondary references.'
          : 'Prefer the provider US or global English policy source for US analysis.',
      };
    }
  } catch {
    return null;
  }

  return null;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return 'invalid-email';
  return `${local.slice(0, 2)}***@${domain}`;
}

export async function GET(request: NextRequest) {
  const session = getSession(request);
  if (!session.valid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const [companies, subscribers] = await Promise.all([
      db.company.findMany({
        include: {
          policies: {
            include: {
              snapshots: {
                orderBy: { version: 'desc' },
                select: {
                  id: true,
                  version: true,
                  text: true,
                  hash: true,
                  publicEvidence: true,
                  createdAt: true,
                },
              },
              changes: {
                orderBy: { createdAt: 'desc' },
                include: {
                  regionImpacts: true,
                },
              },
              checkLogs: {
                select: {
                  id: true,
                  status: true,
                  checkedAt: true,
                  source: true,
                  httpStatus: true,
                  reason: true,
                  finalUrl: true,
                  textHash: true,
                  textLength: true,
                  archiveTimestamp: true,
                },
              },
            },
          },
        },
        orderBy: { name: 'asc' },
      }),
      db.subscriber.findMany({
        select: {
          id: true,
          email: true,
          regions: true,
          industries: true,
          frequency: true,
          unsubscribeToken: true,
          isActive: true,
        },
      }),
    ]);

    const issues: DatasetIssue[] = [];
    const counts: Record<Severity, number> = { critical: 0, warning: 0, info: 0 };
    const areaCounts: Record<string, number> = {};
    let issueSeq = 0;

    const addIssue = (
      severity: Severity,
      issue: Omit<DatasetIssue, 'id' | 'issueKey' | 'severity' | 'reviewStatus' | 'reviewReason' | 'reviewedByRole' | 'reviewedAt'>
    ) => {
      counts[severity]++;
      areaCounts[issue.area] = (areaCounts[issue.area] || 0) + 1;
      if (issues.length >= MAX_ISSUES_RETURNED) return;
      issueSeq++;
      const issueKey = stableIssueKey(issue);
      issues.push({
        id: `${issue.area.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${issueSeq}`,
        issueKey,
        severity,
        reviewStatus: 'open',
        reviewReason: null,
        reviewedByRole: null,
        reviewedAt: null,
        ...issue,
      });
    };

    const now = Date.now();
    const policies = companies.flatMap((company) =>
      company.policies.map((policy) => ({ ...policy, companyName: company.name }))
    );
    const snapshots = policies.flatMap((policy) =>
      policy.snapshots.map((snapshot) => ({ ...snapshot, policyId: policy.id }))
    );
    const changes = policies.flatMap((policy) =>
      policy.changes.map((change) => ({
        ...change,
        policyName: policy.name,
        companyName: policy.companyName,
      }))
    );

    if (companies.length === 0) {
      addIssue('critical', {
        area: 'Inventory',
        entityType: 'system',
        label: 'No companies found',
        detail: 'The monitored-company inventory is empty.',
        action: 'Seed or add monitored companies before publishing the dataset.',
      });
    }
    if (policies.length === 0) {
      addIssue('critical', {
        area: 'Inventory',
        entityType: 'system',
        label: 'No policies found',
        detail: 'No policy documents are currently monitored.',
        action: 'Add at least one policy for each monitored company.',
      });
    }

    const seenCompanySlugs = new Set<string>();
    const seenPolicyUrls = new Map<string, string>();
    const invalidUrlPolicyIds = new Set<string>();
    const sourceFitIssueIds = new Set<string>();
    const hashFailureIds = new Set<string>();
    const stalePolicyIds = new Set<string>();
    let policiesWithSnapshots = 0;
    let policiesWithChanges = 0;
    let policiesWithCheckLogs = 0;
    let policiesWithSuccessfulCheck = 0;
    let policiesWithSourceEvidence = 0;

    for (const company of companies) {
      const slug = company.slug.toLowerCase();
      if (seenCompanySlugs.has(slug)) {
        addIssue('warning', {
          area: 'Inventory',
          entityType: 'company',
          entityId: company.id,
          companyName: company.name,
          label: 'Duplicate company slug ignoring case',
          detail: `Company slug "${company.slug}" collides when normalized.`,
          action: 'Keep slugs unique after lower-casing to avoid ambiguous URLs.',
        });
      }
      seenCompanySlugs.add(slug);
    }

    for (const policy of policies) {
      const urlResult = normalizePolicyUrl(policy.url);
      if (!urlResult.normalized) {
        invalidUrlPolicyIds.add(policy.id);
        addIssue('critical', {
          area: 'URL Hygiene',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Invalid policy URL',
          detail: urlResult.reason || 'Policy URL failed validation.',
          action: 'Replace the monitored URL with a public HTTP(S) policy page.',
        });
      } else {
        const previousPolicyId = seenPolicyUrls.get(urlResult.normalized);
        if (previousPolicyId && previousPolicyId !== policy.id) {
          invalidUrlPolicyIds.add(policy.id);
          addIssue('warning', {
            area: 'URL Hygiene',
            entityType: 'policy',
            entityId: policy.id,
            companyName: policy.companyName,
            policyName: policy.name,
            label: 'Duplicate policy URL',
            detail: 'Another monitored policy points to the same normalized URL.',
            action: 'Verify whether these policies should be merged or given distinct source URLs.',
          });
        }
        seenPolicyUrls.set(urlResult.normalized, policy.id);

        const sourceWarning = sourceFitWarning(policy.url, policy.jurisdiction);
        if (sourceWarning) {
          sourceFitIssueIds.add(policy.id);
          addIssue('warning', {
            area: 'Source Fit',
            entityType: 'policy',
            entityId: policy.id,
            companyName: policy.companyName,
            policyName: policy.name,
            label: sourceWarning.label,
            detail: sourceWarning.detail,
            action: sourceWarning.action,
          });
        }
      }

      if (!policy.currentText || policy.currentText.trim().length < 500) {
        addIssue('warning', {
          area: 'Coverage',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Policy text is missing or very short',
          detail: `Current text length is ${policy.currentText?.length || 0} characters.`,
          action: 'Re-scan the policy source and confirm scraper extraction quality.',
        });
      }

      if (!isDataStatus(policy.dataStatus)) {
        addIssue('critical', {
          area: 'Confidence Status',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Invalid Dataset QA status',
          detail: `"${policy.dataStatus}" is not one of: ${DATA_STATUSES.join(', ')}.`,
          action: 'Normalize the policy dataStatus before publishing confidence indicators.',
        });
      }

      const normalizedStatus = normalizeDataStatus(policy.dataStatus, 'Needs Review');
      const seededRecord = isSeededIngestionMethod(policy.ingestionMethod);
      if (seededRecord) {
        addIssue('critical', {
          area: 'Source Evidence',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Seeded record is not source-verified',
          detail: 'This policy is backed by seeded/demo text, not by a recorded direct, HTTP/2, VPS-rendered, Wayback, or Common Crawl retrieval.',
          action: 'Run a fresh scan and keep the record out of public confidence views until ingestionMethod is replaced by a verified source path.',
        });
      }

      if (normalizedStatus === 'Needs Review' || normalizedStatus === 'Unavailable' || normalizedStatus === 'Partial') {
        addIssue(normalizedStatus === 'Unavailable' ? 'critical' : 'warning', {
          area: 'Confidence Status',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: `Policy status is ${normalizedStatus}`,
          detail: 'This policy should be reviewed before it is treated as a high-confidence source in public analysis.',
          action: 'Run a fresh scan, inspect the configured source, and record the review outcome.',
        });
      }

      if (!policy.lastCheckDate) {
        addIssue('warning', {
          area: 'Confidence Status',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Missing last check timestamp',
          detail: 'The policy does not expose a lastCheckDate value.',
          action: 'Run a scan or backfill confidence metadata for this policy.',
        });
      }

      if (policy.lastSuccessfulCheckDate && policy.snapshots.some(snapshot => snapshot.publicEvidence && snapshot.hash === policy.currentHash)) {
        policiesWithSuccessfulCheck++;
        if (policy.lastCheckDate && policy.lastSuccessfulCheckDate > policy.lastCheckDate) {
          addIssue('warning', {
            area: 'Confidence Status',
            entityType: 'policy',
            entityId: policy.id,
            companyName: policy.companyName,
            policyName: policy.name,
            label: 'Successful check timestamp is after last check',
            detail: 'lastSuccessfulCheckDate should not be newer than lastCheckDate.',
            action: 'Normalize confidence timestamps for this policy.',
          });
        }
      } else if (normalizedStatus === 'Available' || normalizedStatus === 'Reviewed') {
        addIssue('warning', {
          area: 'Confidence Status',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Available policy without successful check timestamp',
          detail: `Policy status is ${normalizedStatus}, but lastSuccessfulCheckDate is empty.`,
          action: 'Backfill successful-check metadata or downgrade the policy status.',
        });
      }

      const latestLog = newestTimestampedRecord(policy.checkLogs);
      const verifiedSourceLog = policy.checkLogs.find((log) => (
        (log.status === 'Available' || log.status === 'Reviewed')
        && Boolean(log.source)
        && !isSeededIngestionMethod(log.source)
        && Boolean(log.textHash)
        && policy.snapshots.some(snapshot => snapshot.publicEvidence && snapshot.hash === log.textHash)
      ));
      if (latestLog) {
        policiesWithCheckLogs++;
        if (!seededRecord && verifiedSourceLog) {
          policiesWithSourceEvidence++;
        }
        if (
          (latestLog.source === 'wayback' || latestLog.source === 'commoncrawl') &&
          latestLog.status === 'Available' &&
          !latestLog.archiveTimestamp
        ) {
          addIssue('critical', {
            area: 'Archive Evidence',
            entityType: 'policy',
            entityId: policy.id,
            companyName: policy.companyName,
            policyName: policy.name,
            label: 'Archive retrieval without snapshot timestamp',
            detail: `Latest source is ${latestLog.source}, but archiveTimestamp is missing.`,
            action: 'Re-run the scan with archive timestamp persistence before treating this source as publishable evidence.',
          });
        }
        if (
          latestLog.status === 'Available' &&
          (latestLog.textLength === 200_000 || latestLog.reason === 'text_truncated_at_max_length')
        ) {
          addIssue('critical', {
            area: 'Extraction Completeness',
            entityType: 'policy',
            entityId: policy.id,
            companyName: policy.companyName,
            policyName: policy.name,
            label: 'Available source appears truncated at storage cap',
            detail: `Latest check length=${latestLog.textLength ?? 'unknown'}, reason=${latestLog.reason || 'none'}.`,
            action: 'Downgrade this policy to Partial and re-run extraction before publishing scores or summaries.',
          });
        }
        if (!VALID_DATA_STATUSES.has(latestLog.status)) {
          addIssue('critical', {
            area: 'Confidence Log',
            entityType: 'policy',
            entityId: policy.id,
            companyName: policy.companyName,
            policyName: policy.name,
            label: 'Invalid check-log status',
            detail: `Latest check log stores unsupported status "${latestLog.status}".`,
            action: 'Normalize PolicyCheckLog.status values to the confidence status allowlist.',
          });
        }
        if (isDataStatus(policy.dataStatus) && latestLog.status !== policy.dataStatus) {
          addIssue('warning', {
            area: 'Confidence Log',
            entityType: 'policy',
            entityId: policy.id,
            companyName: policy.companyName,
            policyName: policy.name,
            label: 'Latest check log does not match policy status',
            detail: `Policy=${policy.dataStatus}; latest log=${latestLog.status}.`,
            action: 'Run a fresh scan or reconcile the policy summary fields with the latest check log.',
          });
        }
      } else {
        addIssue('warning', {
          area: 'Confidence Log',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Missing check log',
          detail: 'The policy has summary confidence fields but no persistent check-log row.',
          action: 'Run npm run db:backfill-check-logs once after applying the schema update.',
        });
      }

      if (!policy.currentHash || hashText(policy.currentText) !== policy.currentHash) {
        hashFailureIds.add(policy.id);
        addIssue('critical', {
          area: 'Hash Integrity',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Current policy hash mismatch',
          detail: 'The stored currentHash does not match the SHA-256 hash of currentText.',
          action: 'Rebuild this policy snapshot from source before relying on diffs.',
        });
      }

      if (policy.snapshots.length > 0) {
        policiesWithSnapshots++;
      } else {
        addIssue('warning', {
          area: 'Coverage',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Policy has no snapshots',
          detail: 'Snapshot history is required for reproducible change analysis.',
          action: 'Run the scraper/seed pipeline to create an initial snapshot.',
        });
      }

      const hasVerifiedBaseline =
        policy.snapshots.some((snapshot) => snapshot.publicEvidence) &&
        !seededRecord &&
        Boolean(verifiedSourceLog);

      const publicChangeCount = policy.changes.filter((change) => change.publicEvidence).length;
      if (publicChangeCount > 0) {
        policiesWithChanges++;
        const hiddenChangeCount = policy.changes.filter((change) => !change.publicEvidence).length;
        if (hiddenChangeCount > 0) {
          addIssue('info', {
            area: 'Public Evidence Gate',
            entityType: 'policy',
            entityId: policy.id,
            companyName: policy.companyName,
            policyName: policy.name,
            label: 'Historical changes are hidden from public evidence',
            detail: `${hiddenChangeCount} PolicyChange row(s) are retained for admin inspection but are not marked publicEvidence.`,
            action: 'Keep hidden rows private unless a verified source retrieval explicitly promotes replacement evidence.',
          });
        }
      } else if (hasVerifiedBaseline) {
        policiesWithChanges++;
      } else {
        addIssue('warning', {
          area: 'Coverage',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Policy has no AI change analysis',
          detail: 'No PolicyChange rows exist for this monitored policy.',
          action: 'Retrieve and verify a public baseline first. Analyze supported source changes; missing evidence must remain unassessed.',
        });
      }

      // Historical/private captures do not replace the accepted comparison baseline.
      const latestSnapshot = policy.snapshots.find((snapshot) => snapshot.publicEvidence);
      const hiddenSnapshotCount = policy.snapshots.filter((snapshot) => !snapshot.publicEvidence).length;
      if (hiddenSnapshotCount > 0) {
        addIssue('info', {
          area: 'Public Evidence Gate',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Historical snapshots are hidden from public evidence',
          detail: `${hiddenSnapshotCount} PolicySnapshot row(s) are retained for admin inspection but are not marked publicEvidence.`,
          action: 'Do not expose these snapshots publicly unless they are recreated from verified source retrieval.',
        });
      }
      if (latestSnapshot && latestSnapshot.hash !== policy.currentHash) {
        hashFailureIds.add(latestSnapshot.id);
        addIssue('critical', {
          area: 'Hash Integrity',
          entityType: 'snapshot',
          entityId: latestSnapshot.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Latest snapshot does not match current policy hash',
          detail: `Latest snapshot version ${latestSnapshot.version} is not aligned with policy.currentHash.`,
          action: 'Reconcile current policy fields with the latest snapshot before publishing.',
        });
      }

      const versionsAsc = [...policy.snapshots].sort((a, b) => a.version - b.version);
      for (let i = 0; i < versionsAsc.length; i++) {
        const snapshot = versionsAsc[i];
        if (hashText(snapshot.text) !== snapshot.hash) {
          hashFailureIds.add(snapshot.id);
          addIssue('critical', {
            area: 'Hash Integrity',
            entityType: 'snapshot',
            entityId: snapshot.id,
            companyName: policy.companyName,
            policyName: policy.name,
            label: 'Snapshot hash mismatch',
            detail: `Snapshot version ${snapshot.version} hash does not match its text.`,
            action: 'Regenerate or quarantine the affected snapshot.',
          });
        }
        if (snapshot.version !== i + 1) {
          addIssue('warning', {
            area: 'Snapshot Chain',
            entityType: 'snapshot',
            entityId: snapshot.id,
            companyName: policy.companyName,
            policyName: policy.name,
            label: 'Snapshot version gap',
            detail: `Expected version ${i + 1}, found version ${snapshot.version}.`,
            action: 'Inspect historical imports and normalize version sequencing if needed.',
          });
        }
      }

      if (!hasFreshLiveCheck(policy.checkLogs, now)) {
        stalePolicyIds.add(policy.id);
        addIssue('warning', {
          area: 'Freshness',
          entityType: 'policy',
          entityId: policy.id,
          companyName: policy.companyName,
          policyName: policy.name,
          label: 'Live source verification is stale',
          detail: `No successful live acquisition within ${LIVE_CHECK_MAX_AGE_HOURS} hours. Metadata edits, archive recovery and failed attempts do not refresh this gate.`,
          action: 'Run a fresh cron scan and verify the source page is reachable.',
        });
      }
    }

    let validJsonFields = 0;
    let totalJsonFields = 0;
    let assessedKpiCells = 0;
    let totalKpiCells = 0;
    let presentRegionImpacts = 0;
    let validRegionImpacts = 0;
    const expectedRegionImpacts = changes.length * EXPECTED_REGION_IMPACTS.length;

    for (const change of changes) {
      if (!VALID_RISKS.has(change.overallRisk) || change.overallScore < 1 || change.overallScore > 10) {
        addIssue('critical', {
          area: 'Risk Scoring',
          entityType: 'change',
          entityId: change.id,
          companyName: change.companyName,
          policyName: change.policyName,
          label: 'Invalid risk score or label',
          detail: `Score=${change.overallScore}, risk=${change.overallRisk}.`,
          action: 'Re-run AI analysis or correct the affected PolicyChange row.',
        });
      } else if (expectedRisk(change.overallScore) !== change.overallRisk) {
        addIssue('warning', {
          area: 'Risk Scoring',
          entityType: 'change',
          entityId: change.id,
          companyName: change.companyName,
          policyName: change.policyName,
          label: 'Risk label does not match score band',
          detail: `Score ${change.overallScore} maps to ${expectedRisk(change.overallScore)}, but row stores ${change.overallRisk}.`,
          action: 'Normalize risk labels to keep filters and badges consistent.',
        });
      }

      if (!change.aiSummaryEn || !change.aiSummaryIt || change.aiSummaryEn.length < 80 || change.aiSummaryIt.length < 80) {
        addIssue('warning', {
          area: 'AI Analysis',
          entityType: 'change',
          entityId: change.id,
          companyName: change.companyName,
          policyName: change.policyName,
          label: 'AI summary is missing or too short',
          detail: 'Executive summaries should be present in both English and Italian.',
          action: 'Re-run Gemini analysis for this change.',
        });
      }

      if (!change.tldrEn || !change.tldrIt) {
        addIssue('warning', {
          area: 'AI Analysis',
          entityType: 'change',
          entityId: change.id,
          companyName: change.companyName,
          policyName: change.policyName,
          label: 'TL;DR is incomplete',
          detail: 'The public pages rely on concise bilingual takeaways.',
          action: 'Re-run analysis or backfill TL;DR fields.',
        });
      }

      for (const [fieldName, value] of [
        ['keyPointsJson', change.keyPointsJson],
        ['riskReasonsJson', change.riskReasonsJson],
        ['remediationsJson', change.remediationsJson],
      ] as const) {
        totalJsonFields++;
        const parsed = parseJsonArray(value);
        if (!parsed.valid) {
          addIssue('critical', {
            area: 'AI JSON',
            entityType: 'change',
            entityId: change.id,
            companyName: change.companyName,
            policyName: change.policyName,
            label: `Invalid ${fieldName}`,
            detail: 'Structured AI JSON could not be parsed as an array.',
            action: 'Regenerate structured AI output for this PolicyChange.',
          });
        } else if (parsed.count === 0) {
          addIssue('warning', {
            area: 'AI JSON',
            entityType: 'change',
            entityId: change.id,
            companyName: change.companyName,
            policyName: change.policyName,
            label: `Empty ${fieldName}`,
            detail: 'Structured AI JSON exists but has no items.',
            action: 'Backfill meaningful structured analysis items.',
          });
          validJsonFields++;
        } else {
          validJsonFields++;
        }
      }

      let assessedForChange = 0;
      for (const field of KPI_FIELDS) {
        totalKpiCells++;
        const value = (change as unknown as Record<string, string>)[field];
        if (value && value !== 'Not assessed') {
          assessedKpiCells++;
          assessedForChange++;
        }
      }
      if (assessedForChange < KPI_FIELDS.length) {
        addIssue('warning', {
          area: 'KPI Coverage',
          entityType: 'change',
          entityId: change.id,
          companyName: change.companyName,
          policyName: change.policyName,
          label: 'Incomplete KPI assessment',
          detail: `${assessedForChange}/${KPI_FIELDS.length} KPI fields are assessed.`,
          action: 'Re-run analysis with the structured KPI schema.',
        });
      }

      const impactKeys = new Set(
        change.regionImpacts.map((impact) => `${impact.region}:${impact.perspective}`)
      );
      for (const [region, perspective] of EXPECTED_REGION_IMPACTS) {
        if (impactKeys.has(`${region}:${perspective}`)) {
          presentRegionImpacts++;
          if (change.regionImpacts.some(impact => impact.region === region && impact.perspective === perspective && isCompleteRegionalImpact(impact))) validRegionImpacts++;
        } else {
          addIssue('warning', {
            area: 'Region Impact',
            entityType: 'change',
            entityId: change.id,
            companyName: change.companyName,
            policyName: change.policyName,
            label: 'Missing regional impact',
            detail: `Missing ${region}/${perspective} analysis.`,
            action: 'Backfill the six expected region-perspective impact rows.',
          });
        }
      }

      for (const impact of change.regionImpacts) {
        if (!isCompleteRegionalImpact(impact)) {
          addIssue('warning', {
            area: 'Region Impact',
            entityType: 'change',
            entityId: change.id,
            companyName: change.companyName,
            policyName: change.policyName,
            label: 'Incomplete regional impact row',
            detail: `${impact.region}/${impact.perspective} is missing valid risk or bilingual analysis.`,
            action: 'Regenerate the regional impact for this change.',
          });
        }
      }
    }

    for (const subscriber of subscribers) {
      if (!isValidSubscriberEmail(subscriber.email)) {
        addIssue('warning', {
          area: 'Subscribers',
          entityType: 'subscriber',
          entityId: subscriber.id,
          label: 'Invalid subscriber email',
          detail: `${maskEmail(subscriber.email)} does not look like a valid email address.`,
          action: 'Correct or deactivate this subscriber record.',
        });
      }
      if (!subscriber.unsubscribeToken || subscriber.unsubscribeToken.length < 16) {
        addIssue('critical', {
          area: 'Subscribers',
          entityType: 'subscriber',
          entityId: subscriber.id,
          label: 'Missing unsubscribe token',
          detail: `${maskEmail(subscriber.email)} has no usable unsubscribe token.`,
          action: 'Regenerate the subscriber token before sending email.',
        });
      }
      if (!VALID_FREQUENCIES.has(subscriber.frequency)) {
        addIssue('warning', {
          area: 'Subscribers',
          entityType: 'subscriber',
          entityId: subscriber.id,
          label: 'Invalid subscriber frequency',
          detail: `${maskEmail(subscriber.email)} uses frequency "${subscriber.frequency}".`,
          action: 'Normalize frequency to INSTANT or WEEKLY.',
        });
      }

      const regions = subscriber.regions.split(',').map((region) => normalizePreferenceValue(region)).filter(Boolean);
      const industries = subscriber.industries.split(',').map((industry) => normalizePreferenceValue(industry)).filter(Boolean);
      if (regions.length === 0 || regions.some((region) => !VALID_SUBSCRIBER_REGIONS.has(region))) {
        addIssue('warning', {
          area: 'Subscribers',
          entityType: 'subscriber',
          entityId: subscriber.id,
          label: 'Invalid subscriber regions',
          detail: `${maskEmail(subscriber.email)} has unsupported region preferences.`,
          action: 'Normalize regions to EU, US, and/or Global.',
        });
      }
      if (industries.length === 0 || industries.some((industry) => !VALID_SUBSCRIBER_INDUSTRIES.has(industry))) {
        addIssue('warning', {
          area: 'Subscribers',
          entityType: 'subscriber',
          entityId: subscriber.id,
          label: 'Invalid subscriber industries',
          detail: `${maskEmail(subscriber.email)} has unsupported industry preferences.`,
          action: 'Normalize industries to the public subscription allowlist.',
        });
      }
    }

    const kpiCoveragePct = totalKpiCells
      ? Math.round((assessedKpiCells / totalKpiCells) * 1000) / 10
      : 0;
    const regionCoveragePct = expectedRegionImpacts
      ? Math.round((presentRegionImpacts / expectedRegionImpacts) * 1000) / 10
      : 0;
    const jsonCoveragePct = totalJsonFields
      ? Math.round((validJsonFields / totalJsonFields) * 1000) / 10
      : 0;

    const checks: GateCheck[] = [
      {
        id: 'inventory',
        label: 'Inventory',
        status: gateStatus(
          Number(companies.length > 0) + Number(policies.length > 0),
          2
        ),
        passed: Number(companies.length > 0) + Number(policies.length > 0),
        total: 2,
        detail: `${companies.length} companies and ${policies.length} policies loaded.`,
      },
      {
        id: 'url-hygiene',
        label: 'URL Hygiene',
        status: gateStatus(policies.length - invalidUrlPolicyIds.size, policies.length),
        passed: Math.max(policies.length - invalidUrlPolicyIds.size, 0),
        total: policies.length,
        detail: 'Public HTTP(S) source URLs without credentials or private hosts.',
      },
      {
        id: 'source-fit',
        label: 'Source Fit',
        status: gateStatus(policies.length - sourceFitIssueIds.size, policies.length),
        passed: Math.max(policies.length - sourceFitIssueIds.size, 0),
        total: policies.length,
        detail: 'Policy source URLs should match the declared jurisdiction and use canonical English/global sources where available.',
      },
      {
        id: 'source-evidence',
        label: 'Source Evidence',
        status: gateStatus(policiesWithSourceEvidence, policies.length),
        passed: policiesWithSourceEvidence,
        total: policies.length,
        detail: 'Public confidence records must be backed by non-seeded retrieval evidence.',
      },
      {
        id: 'snapshot-coverage',
        label: 'Snapshot Coverage',
        status: gateStatus(policiesWithSnapshots, policies.length),
        passed: policiesWithSnapshots,
        total: policies.length,
        detail: 'Each monitored policy should have at least one version snapshot record.',
      },
      {
        id: 'hash-integrity',
        label: 'Hash Integrity',
        status: gateStatus(policies.length + snapshots.length - hashFailureIds.size, policies.length + snapshots.length),
        passed: Math.max(policies.length + snapshots.length - hashFailureIds.size, 0),
        total: policies.length + snapshots.length,
        detail: 'Current policy text and snapshots must match their SHA-256 hashes.',
      },
      {
        id: 'freshness',
        label: 'Live verification freshness',
        status: gateStatus(policies.length - stalePolicyIds.size, policies.length),
        passed: Math.max(policies.length - stalePolicyIds.size, 0),
        total: policies.length,
        detail: `Successful live acquisition within ${LIVE_CHECK_MAX_AGE_HOURS} hours; based on check-log provenance, not record updatedAt.`,
      },
      {
        id: 'confidence-status',
        label: 'Confidence Status',
        status: gateStatus(
          policies.filter((policy) => isDataStatus(policy.dataStatus)).length,
          policies.length
        ),
        passed: policies.filter((policy) => isDataStatus(policy.dataStatus)).length,
        total: policies.length,
        detail: 'Policy dataStatus values must use the shared confidence status allowlist.',
      },
      {
        id: 'check-log',
        label: 'Check Log',
        status: gateStatus(policiesWithCheckLogs, policies.length),
        passed: policiesWithCheckLogs,
        total: policies.length,
        detail: 'Each monitored policy should have at least one persistent check-log row.',
      },
      {
        id: 'successful-checks',
        label: 'Successful Checks',
        status: gateStatus(policiesWithSuccessfulCheck, policies.length),
        passed: policiesWithSuccessfulCheck,
        total: policies.length,
        detail: 'Available or reviewed policy records should expose a last successful fetch timestamp.',
      },
      {
        id: 'ai-json',
        label: 'AI JSON',
        status: gateStatus(validJsonFields, totalJsonFields),
        passed: validJsonFields,
        total: totalJsonFields,
        detail: 'Structured key points, risk reasons, and remediations parse cleanly.',
      },
      {
        id: 'kpi-coverage',
        label: 'KPI Coverage',
        status: gateStatus(assessedKpiCells, totalKpiCells),
        passed: assessedKpiCells,
        total: totalKpiCells,
        detail: `${kpiCoveragePct}% of KPI cells across all stored historical changes are assessed; this is not current public dashboard coverage.`,
      },
      {
        id: 'region-impact',
        label: 'Region Impact Validity',
        status: gateStatus(validRegionImpacts, expectedRegionImpacts),
        passed: validRegionImpacts,
        total: expectedRegionImpacts,
        detail: `${presentRegionImpacts}/${expectedRegionImpacts} expected rows exist; ${validRegionImpacts} have valid risk and non-empty analysis in both languages.`,
      },
      {
        id: 'policy-analysis',
        label: 'Policy Analysis',
        status: gateStatus(policiesWithChanges, policies.length),
        passed: policiesWithChanges,
        total: policies.length,
        detail: 'Each monitored policy should have at least one PolicyChange analysis or a verified baseline established after re-baseline.',
      },
    ];

    const qualityScore = calculateDatasetQualityScore(checks);
    const status: GateStatus =
      counts.critical > 0 || qualityScore < 75
        ? 'fail'
        : counts.warning > 0 || qualityScore < 95
          ? 'warn'
          : 'pass';

    const latestChangeAt = changes.reduce<Date | null>(
      (latest, change) => (!latest || change.createdAt > latest ? change.createdAt : latest),
      null
    );
    const latestPolicyUpdateAt = policies.reduce<Date | null>(
      (latest, policy) => (!latest || policy.updatedAt > latest ? policy.updatedAt : latest),
      null
    );

    const issueReviews = issues.length > 0
      ? await db.datasetQaIssueReview.findMany({
          where: {
            issueKey: {
              in: issues.map((issue) => issue.issueKey),
            },
          },
        })
      : [];
    const reviewByKey = new Map(issueReviews.map((review) => [review.issueKey, review]));
    const reviewedIssues = issues.map((issue) => {
      const review = reviewByKey.get(issue.issueKey);
      const reviewStatus = isIssueReviewStatus(review?.status) ? review.status : 'open';
      return {
        ...issue,
        reviewStatus,
        reviewReason: review?.reason || null,
        reviewedByRole: review?.reviewedByRole || null,
        reviewedAt: review?.updatedAt.toISOString() || null,
      };
    });

    const openIssues = reviewedIssues.filter((issue) => issue.reviewStatus === 'open').length;
    const reviewedIssueCount = reviewedIssues.filter((issue) => issue.reviewStatus === 'reviewed').length;
    const ignoredIssueCount = reviewedIssues.filter((issue) => issue.reviewStatus === 'ignored').length;

    return NextResponse.json({
      role: session.role,
      generatedAt: new Date().toISOString(),
      summary: {
        status,
        qualityScore,
        companies: companies.length,
        policies: policies.length,
        snapshots: snapshots.length,
        changes: changes.length,
        subscribers: subscribers.length,
        activeSubscribers: subscribers.filter((subscriber) => subscriber.isActive).length,
        checkLogs: policies.reduce((total, policy) => total + policy.checkLogs.length, 0),
        policiesWithCheckLogs,
        criticalIssues: counts.critical,
        warningIssues: counts.warning,
        infoIssues: counts.info,
        returnedIssues: issues.length,
        maxIssuesReturned: MAX_ISSUES_RETURNED,
        openIssues,
        reviewedIssues: reviewedIssueCount,
        ignoredIssues: ignoredIssueCount,
        stalePolicies: stalePolicyIds.size,
        hashFailures: hashFailureIds.size,
        kpiCoveragePct,
        regionCoveragePct,
        regionValidityPct: expectedRegionImpacts ? Math.round(validRegionImpacts / expectedRegionImpacts * 1000) / 10 : 0,
        jsonCoveragePct,
        latestChangeAt,
        latestPolicyUpdateAt,
      },
      checks,
      areaSummary: Object.entries(areaCounts)
        .map(([area, count]) => ({ area, count }))
        .sort((a, b) => b.count - a.count),
      issues: reviewedIssues,
    });
  } catch (error) {
    console.error('[Admin Dataset Quality] Error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

function validIssueSnapshot(fields: Record<string, unknown>, issueKey: string): boolean {
  const limits: Record<string, number> = {
    id: 256, issueKey: 64, severity: 24, area: 120, entityType: 40, entityId: 120,
    companyName: 160, policyName: 160, label: 240, detail: 1000, action: 1000,
    reviewStatus: 24, reviewReason: 500, reviewedByRole: 24, reviewedAt: 40,
  };
  return Object.entries(fields).every(([key, value]) => {
    if (!Object.hasOwn(limits, key)) return false;
    if (value === null) return ['reviewReason', 'reviewedByRole', 'reviewedAt'].includes(key);
    if (typeof value !== 'string' || value.length > limits[key]) return false;
    if (key === 'issueKey') return value === issueKey;
    if (key === 'reviewStatus') return isIssueReviewStatus(value);
    if (key === 'severity') return ['critical', 'warning', 'info'].includes(value);
    if (key === 'entityType') return ['company', 'policy', 'snapshot', 'change', 'subscriber', 'system'].includes(value);
    return true;
  });
}

export async function PATCH(request: NextRequest) {
  const session = getSession(request);
  if (!session.valid || !session.role) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  try {
    const parsed = await readBoundedJsonObject(request, 32 * 1024);
    if (!parsed.ok) {
      return NextResponse.json({ error: 'Invalid issue review payload.' }, {
        status: parsed.reason === 'body_too_large' ? 413 : 400,
      });
    }
    const { issueKey, status, issue = {} } = parsed.value;
    if (typeof issueKey !== 'string' || !/^[a-f0-9]{16,64}$/i.test(issueKey) ||
        !isIssueReviewStatus(status) || !issue || typeof issue !== 'object' || Array.isArray(issue)) {
      return NextResponse.json({ error: 'Invalid issue review payload.' }, { status: 400 });
    }

    if (Object.keys(parsed.value).some(key => !['issueKey', 'status', 'reason', 'issue'].includes(key))
      || (parsed.value.reason !== undefined && (typeof parsed.value.reason !== 'string' || parsed.value.reason.length > 500))
      || !validIssueSnapshot(issue as Record<string, unknown>, issueKey)) {
      return NextResponse.json({ error: 'Invalid issue review fields.' }, { status: 400 });
    }
    const reason = cleanText(parsed.value.reason, 500);
    if (status === 'ignored' && !reason) {
      return NextResponse.json({ error: 'Ignoring an issue requires a reason.' }, { status: 400 });
    }

    const fields = issue as Record<string, unknown>;
    const existing = await db.datasetQaIssueReview.findUnique({
      where: { issueKey },
    });

    const issueSnapshot = {
      severity: cleanText(fields.severity, 24) || 'info',
      area: cleanText(fields.area, 120) || 'Dataset QA',
      entityType: cleanText(fields.entityType, 40) || 'system',
      entityId: cleanText(fields.entityId, 120),
      companyName: cleanText(fields.companyName, 160),
      policyName: cleanText(fields.policyName, 160),
      label: cleanText(fields.label, 240) || 'Dataset QA issue',
      detail: cleanText(fields.detail, 1000) || 'No detail provided.',
      action: cleanText(fields.action, 1000) || 'Review the affected record.',
    };

    const reviewed = await db.datasetQaIssueReview.upsert({
      where: { issueKey },
      create: {
        issueKey,
        status,
        reason: status === 'open' ? null : reason || null,
        reviewedByRole: session.role,
        ...issueSnapshot,
      },
      update: {
        status,
        reason: status === 'open' ? null : reason || existing?.reason || null,
        reviewedByRole: session.role,
        ...issueSnapshot,
      },
    });

    await db.adminReviewLog.create({
      data: {
        actorRole: session.role,
        action: `dataset_issue_${status}`,
        targetType: 'dataset_issue',
        targetId: issueKey,
        targetLabel: issueSnapshot.label,
        oldValue: existing?.status || 'open',
        newValue: status,
        note: status === 'open' ? 'Issue reopened for review.' : reason || undefined,
        metadataJson: JSON.stringify({
          issueKey,
          severity: issueSnapshot.severity,
          area: issueSnapshot.area,
          entityType: issueSnapshot.entityType,
          entityId: issueSnapshot.entityId,
          companyName: issueSnapshot.companyName,
          policyName: issueSnapshot.policyName,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      issueKey,
      status: reviewed.status,
      reviewedByRole: reviewed.reviewedByRole,
      reviewedAt: reviewed.updatedAt,
    });
  } catch (error) {
    console.error('[Admin Dataset Quality] Review update error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
