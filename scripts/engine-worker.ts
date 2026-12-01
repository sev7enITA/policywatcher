/** The managed server owns the hosted worker and its durable leader lease. */
import { managedWorkerRequired } from '../src/lib/productionEngine';
import { experimentalChannelsAvailable } from '../src/lib/scanChannels';

async function main() {
  if (managedWorkerRequired()) throw new Error('managed_worker_required');
  if (process.env.POLICYWATCHER_ENGINE_V6 !== '1' || !process.env.DATABASE_URL) throw new Error('Explicit ENGINE_V6 and DATABASE_URL are required');
  if (process.env.POLICYWATCHER_ENGINE_CHANNELS === '1' && !experimentalChannelsAvailable()) {
    throw new Error('channel_worker_context_invalid');
  }
  const { workerStep } = await import('../src/lib/engine/pipeline');
  const { outboxStep } = await import('../src/lib/engine/outbox');
  const { db } = await import('../src/lib/db');
  let stopping = false;
  process.on('SIGTERM', () => { stopping = true; });
  process.on('SIGINT', () => { stopping = true; });
  const once = process.argv.includes('--once');
  try {
    do {
      const worked = await workerStep();
      const delivered = await outboxStep();
      if (!worked && !delivered && !once) await new Promise(resolve => setTimeout(resolve, 2000));
    } while (!once && !stopping);
  } finally {
    await db.$disconnect();
  }
}
void main().catch(() => { console.error('[Engine] Worker stopped; inspect durable task status.'); process.exitCode = 1; });
