import { db } from './db';
import { publicChangeWhere, publishedAssessmentFilter } from './publicDataGate';

export { publishedAssessmentFilter } from './publicDataGate';

/** A predecessor is an earlier screening of this policy, visible to the reader now. */
export function previousPublicAssessment(policyId: string, screenedAt: Date, asOf: Date) {
  return db.policyChange.findFirst({
    where: publicChangeWhere({ ...publishedAssessmentFilter(asOf), policyId, createdAt: { lt: screenedAt } }, asOf),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, overallScore: true, overallRisk: true, createdAt: true },
  });
}
