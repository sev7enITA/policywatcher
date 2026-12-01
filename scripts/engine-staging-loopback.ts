/** Qualification adapter for the actual cron route and instrumented worker, bound only to loopback. */
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { productionEngineAvailable } from '../src/lib/productionEngine';

async function main() {
  if (process.env.POLICYWATCHER_DEPLOYMENT_TARGET !== 'staging' || !productionEngineAvailable()
      || process.env.POLICYWATCHER_ENGINE_NOTIFICATIONS !== '0') throw new Error('isolated_staging_required');
  const { register } = await import('../src/instrumentation');
  await register();
  const { getHostedWorkerStatus, stopHostedPreviewWorker } = await import('../src/lib/engine/hostedWorker');
  const { GET, POST } = await import('../src/app/api/cron/check-all/route');
  const { db } = await import('../src/lib/db');
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname !== '/api/cron/check-all' || !['GET', 'POST'].includes(req.method || '')) {
        res.writeHead(404).end(); return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const headers = new Headers();
      for (const [key,value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(key,value);
      const request = new NextRequest(url, {method: req.method, headers, body: req.method === 'POST' ? Buffer.concat(chunks).toString() : undefined});
      const response = await (req.method === 'POST' ? POST(request) : GET(request));
      res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
    } catch {
      res.writeHead(500).end();
    }
  });
  const deadline = Date.now() + 30_000;
  while (!(await getHostedWorkerStatus()).active) {
    if (Date.now() > deadline) throw new Error('worker_start_timeout');
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (process.argv.includes('--unix')) {
    // The Hostinger SSH shell supports filesystem sockets but can refuse TCP loopback.
    // The caller starts this process inside the private qualification directory with umask 077.
    if (process.env.DATABASE_URL !== 'file:' + process.cwd() + '/staging.db'
        || !/\/engine6-private-qualification\/cutover-[\w-]+$/.test(process.cwd())) throw new Error('private_socket_directory_required');
    process.umask(0o077);
    server.listen('qualification.sock');
  } else server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    if (address && typeof address !== 'string') writeFileSync('loopback-port', String(address.port), {mode: 0o600, flag: 'wx'});
  });
  process.once('SIGTERM', async () => { server.close(); await stopHostedPreviewWorker(); await db.$disconnect(); });
}
main().catch(error => { console.error(error); process.exitCode = 1; });
