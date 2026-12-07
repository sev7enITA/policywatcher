/**
 * PolicyWatcher - Weekly Digest Cron Endpoint
 *
 * @route GET /api/cron/weekly
 *
 * Designed to be triggered by a cron scheduler once per week. Collects all
 * policy changes from the last 7 days, filters them per subscriber's
 * region/industry preferences, and sends personalised weekly digest emails.
 *
 * @auth    Bearer token via `Authorization` header (validated by `isAuthorized`).
 * @rateLimit None (protected by auth).
 *
 * @returns {{ success: boolean, message: string }}
 */
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sendWeeklyDigest, ChangedPolicySummary } from '@/lib/mailer';
import { classifyPolicyChange, classificationSnapshotSelect } from '@/lib/changeClassification';
import { shouldNotifyChange } from '@/lib/changeClassificationTypes';
import { isAuthorized } from '@/lib/auth';
import { normalizePreferenceKey, splitPreferenceKeys } from '@/lib/subscriberPreferences';
import { publishedAssessmentFilter } from '@/lib/publicAssessment';
import { publicChangeWhere } from '@/lib/publicDataGate';
import { cleanupOldAdminAccessLogs } from '@/lib/adminAccessLog';
import { cleanupAdminDashboardTelemetry } from '@/lib/adminDashboardTelemetryStorage';

/**
 * Sends a personalised weekly digest to every active WEEKLY subscriber.
 *
 * Steps:
 * 1. Fetch subscribers with `frequency = 'WEEKLY'`.
 * 2. Query PolicyChanges published within the last 7 days.
 * 3. For each subscriber, filter changes by matching regions & industries.
 * 4. Send the digest email (failures are logged but do not abort the loop).
 *
 * @param request - The incoming request (must pass auth check).
 * @returns JSON success message with the count of emails sent.
 */
// GET endpoint to be triggered by a weekly cron job
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    try {
      await cleanupAdminDashboardTelemetry();
    } catch (cleanupError) {
      console.warn('[Weekly Cron] Dashboard telemetry retention cleanup failed:', cleanupError);
    }

    // 1. Get all active subscribers with WEEKLY frequency
    const subscribers = await db.subscriber.findMany({
      where: { 
        isActive: true,
        frequency: 'WEEKLY'
      },
    });

    if (subscribers.length === 0) {
      return NextResponse.json({ success: true, message: 'No active weekly subscribers.' });
    }

    // 2. Get recent policy changes (last 7 days)
    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const recentChanges = await db.policyChange.findMany({
      where: publicChangeWhere({
        ...publishedAssessmentFilter(now),
        publicPublishedAt: { gte: sevenDaysAgo, lte: now },
      }),
      include: {
        oldSnapshot: { select: classificationSnapshotSelect },
        newSnapshot: { select: classificationSnapshotSelect },
        policy: {
          include: {
            company: true,
          },
        },
      },
      orderBy: [{ publicPublishedAt: 'desc' }, { id: 'asc' }],
    });

    // 3. Map to ChangedPolicySummary format
    const mappedChanges: ChangedPolicySummary[] = recentChanges.map((change) => ({
      changeId: change.id,
      classification: classifyPolicyChange(change),
      companyName: change.policy.company.name,
      policyName: change.policy.name,
      overallRisk: change.overallRisk,
      overallScore: change.overallScore,
      summaryEn: change.aiSummaryEn.substring(0, 300),
      url: change.policy.url,
      region: change.policy.jurisdiction,
      industry: change.policy.company.industry,
    }));

    // 4. Send personalized weekly digest to each subscriber
    let sentCount = 0;
    for (const sub of subscribers) {
      const subscriberRegions = splitPreferenceKeys(sub.regions);
      const subscriberIndustries = splitPreferenceKeys(sub.industries);

      const filteredChanges = mappedChanges.filter(p => {
        const hasRegion = subscriberRegions.includes(normalizePreferenceKey(p.region));
        const hasIndustry = subscriberIndustries.includes(normalizePreferenceKey(p.industry));
        return hasRegion && hasIndustry && shouldNotifyChange(p.classification);
      });

      try {
        const sent = await sendWeeklyDigest(
          sub.email,
          sub.name || undefined,
          filteredChanges,
          sub.unsubscribeToken
        );
        if (sent) sentCount++;
      } catch (err) {
        console.error(`Failed to send weekly digest to ${sub.email}:`, err);
      }
    }

    try {
      await cleanupOldAdminAccessLogs();
    } catch (cleanupError) {
      console.warn('[Weekly Cron] Admin access log retention cleanup failed:', cleanupError);
    }

    return NextResponse.json({ success: true, message: `Sent weekly updates to ${sentCount} subscribers.` });
  } catch (error) {
    console.error('Weekly cron error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
