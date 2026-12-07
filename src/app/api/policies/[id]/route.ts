import { hasValidSourceQuery } from '@/lib/dataSourceRegistry';
import { publicChangeFields } from '@/lib/publicChangeFields';
/**
 * PolicyWatcher - Single Policy Detail API
 *
 * @route GET /api/policies/[id]
 *
 * Returns the full detail of a single policy identified by its UUID,
 * including the parent company, all snapshots (newest first), and all
 * recorded changes with their region impacts and diff snapshots.
 *
 * @auth    None (public endpoint).
 * @rateLimit 60 requests / minute per IP.
 *
 * @returns {Policy} The complete policy object with nested relations, or 404.
 */
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { classifyPolicyChange } from '@/lib/changeClassification';
import { rateLimit } from '@/lib/rateLimit';
import { publishedAssessmentFilter, publicPolicyWhere, publicSnapshotWhere } from '@/lib/publicDataGate';

/**
 * Fetches a single policy by its dynamic `[id]` route parameter.
 *
 * Eagerly loads the parent company, all version snapshots, and the full
 * change history (with old/new snapshot refs and region impacts) so the
 * PolicyDetails slide-over can render everything in one request.
 *
 * @param request - The incoming Next.js request.
 * @param params  - Route params promise containing `{ id: string }`.
 * @returns JSON policy object, 404 if not found, or 500 on error.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const limited = rateLimit(request, { intervalMs: 60_000, max: 60, name: 'public-policy-detail' });
  if (limited) return limited;
  if (!hasValidSourceQuery('policyDetails', request.nextUrl.searchParams)) {
    return NextResponse.json({ error: 'Unknown or repeated query parameter.' }, { status: 400 });
  }

  try {
    const { id } = await params;

    const policy = await db.policy.findFirst({
      where: publicPolicyWhere({ id }),
      include: {
        company: true,
        snapshots: {
          where: publicSnapshotWhere(),
          orderBy: {
            version: 'desc',
          },
        },
        changes: {
          where: publishedAssessmentFilter(new Date()),
          orderBy: {
            createdAt: 'desc',
          },
          include: {
            oldSnapshot: true,
            newSnapshot: true,
            regionImpacts: true,
          },
        },
        checkLogs: {
          orderBy: {
            checkedAt: 'desc',
          },
          take: 10,
        },
      },
    });

    if (!policy) {
      return NextResponse.json(
        { error: 'Policy non trovata.' },
        { status: 404 }
      );
    }

    // Fetch all sibling policies (same company) so the UI can show
    // the full inventory of monitored documents for this company.
    const siblingPolicies = await db.policy.findMany({
      where: publicPolicyWhere({ companyId: policy.companyId }),
      select: {
        id: true,
        name: true,
        type: true,
        url: true,
        jurisdiction: true,
        currentHash: true,
        dataStatus: true,
        ingestionMethod: true,
        lastCheckDate: true,
        lastSuccessfulCheckDate: true,
        updatedAt: true,
        snapshots: {
          where: publicSnapshotWhere(),
          orderBy: { version: 'desc' },
          take: 1,
          select: { version: true, createdAt: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    return NextResponse.json({ ...policy, changes: policy.changes.map(change => ({
      ...publicChangeFields(change),
      oldSnapshot: change.oldSnapshot?.publicEvidence ? change.oldSnapshot : null,
      newSnapshot: change.newSnapshot?.publicEvidence ? change.newSnapshot : null,
      diff: change.oldSnapshot?.publicEvidence && change.newSnapshot?.publicEvidence ? change.diff : '',
      classification: classifyPolicyChange(change),
    })), siblingPolicies });
  } catch (error) {
    console.error('Error fetching policy details:', error);
    return NextResponse.json(
      { error: 'Unable to retrieve the policy.' },
      { status: 500 }
    );
  }
}
