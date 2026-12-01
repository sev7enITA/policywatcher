/** After the 500 run, exercise the flag-off recovery using a separate interrupted-run fixture. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { productionEngineWorkspaceAvailable } from '../src/lib/productionEngine';

async function main() {
  assert.equal(process.env.POLICYWATCHER_DEPLOYMENT_TARGET, 'staging');
  assert.equal(process.env.POLICYWATCHER_ENGINE_V6, '0');
  assert.match(process.env.DATABASE_URL || '', /\/engine6-private-qualification\/cutover-[\w-]+\/staging\.db$/);
  assert(productionEngineWorkspaceAvailable());
  const { db } = await import('../src/lib/db');
  try {
    const { createSessionToken, COOKIE_NAME } = await import('../src/lib/adminAuth');
    const admin = await import('../src/app/api/admin/engine/route');
    const cron = await import('../src/app/api/cron/check-all/route');
    const original = await db.engineRun.findFirstOrThrow({where: {requestedBy: 'scheduler', status: 'completed', selected: 500}});
    const policy = await db.policy.findFirstOrThrow();
    const key = randomUUID();
    const run = await db.engineRun.create({data: {requestKey: key, requestedBy: 'rollback-fixture', status: 'running', selected: 1, channelMetadataJson: original.channelMetadataJson}});
    const task = await db.engineTask.create({data: {runId: run.id, key, kind: 'policy', status: 'running', stage: 'evaluate',
      inputJson: '{}', checkpointJson: '{"retained":true}', policyId: policy.id, activePolicyId: policy.id,
      leaseToken: key, leaseExpiresAt: new Date(Date.now()+60_000), totalAttempts: 1}});
    await db.engineAttempt.create({data: {id: key, taskId: task.id, stage: 'evaluate', generation: 1}});
    const secret = process.env.API_SECRET;
    assert(secret);
    const stable = () => cron.POST(new NextRequest('http://127.0.0.1/api/cron/check-all', {method:'POST',
      headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify({notificationMode:'silent',companySlug:'empty-'+key})}));
    const cookie = createSessionToken('admin');
    assert(cookie);
    const cancel = (authenticated: boolean) => admin.POST(new NextRequest('http://127.0.0.1/api/admin/engine', {method:'POST',
      headers:{'content-type':'application/json',...(authenticated ? {cookie: COOKIE_NAME+'='+cookie} : {})},
      body:JSON.stringify({action:'rollback-cancel',runId:run.id,note:'Staging qualification of rollback with an active policy task.'})}));
    assert.equal((await stable()).status,409);
    assert.equal((await cancel(false)).status,403);
    assert.equal((await cancel(true)).status,200);
    assert.equal((await cancel(true)).status,200);
    const saved = await db.engineTask.findUniqueOrThrow({where:{id:task.id}});
    assert.equal(saved.checkpointJson,task.checkpointJson);
    assert.equal(saved.activePolicyId,null);
    assert.equal(saved.leaseToken,null);
    assert.equal((await db.engineAttempt.findUniqueOrThrow({where:{id:key}})).status,'cancelled');
    assert.equal(await db.adminReviewLog.count({where:{action:'engine_rollback_cancelled',targetId:run.id}}),1);
    assert.equal((await stable()).status,200);
    assert.equal((await db.engineRun.findUniqueOrThrow({where:{id:original.id}})).status,'completed');
    console.log(JSON.stringify({passed:true,fixtureRun:run.id,retained500Run:original.id,stableWhileBusy:409,
      anonymousCancel:403,adminCancel:200,replayAuditRows:1,checkpointRetained:true,stableAfterCancel:200,stableScope:'empty'}));
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
