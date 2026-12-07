import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import dns from 'node:dns/promises';
import { createServer } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { test } from 'node:test';
import { chromium } from 'playwright';

async function listen(server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + server.address().port;
}
async function stop(server) {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}

test('renders a hydrated public notice in Chromium through an offline fixture transport', async t => {
  const host = 'fixture.example.org';
  const notice = 'http://' + host + '/privacy';
  const requests = [];
  const fixture = createServer((req, res) => {
    if (req.url === notice) {
      requests.push('document');
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<article>Loading</article><img src="/logo"><script src="/notice.js"></script>');
    } else if (req.url === 'http://' + host + '/notice.js') {
      requests.push('script');
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end("document.querySelector('article').textContent = 'Current retention period: 30 days.';");
    } else {
      if (req.url === 'http://' + host + '/logo') requests.push('image');
      res.writeHead(404).end();
    }
  });
  // This fixture never forwards HTTP or CONNECT requests to another host.
  fixture.on('connect', (_req, socket) => socket.destroy());
  const proxy = await listen(fixture);
  t.after(() => stop(fixture));
  const launch = chromium.launch.bind(chromium);
  t.mock.method(chromium, 'launch', async options => {
    const browser = await launch({ ...options, proxy: { server: proxy } });
    t.after(() => browser.close());
    return browser;
  });
  const lookup = dns.lookup.bind(dns);
  t.mock.method(dns, 'lookup', (name, ...args) =>
    name === host ? Promise.resolve([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 },
      { address: '2606:4700:4700:0000:0000:0000:0000:1111', family: 6 },
    ]) : lookup(name, ...args));
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const secret = randomUUID();
  process.env.RENDERER_SECRET = secret;
  process.env.RENDERER_ALLOW_HTTP = 'true';
  process.env.RENDERER_ALLOWED_DOMAINS = 'example.org';
  const { createRendererServer } = await import('./server.mjs');
  const service = createRendererServer();
  const origin = await listen(service);
  t.after(() => stop(service));
  const health = await (await fetch(origin + '/healthz')).json();
  assert.equal(health.ok, true);
  const ready = await (await fetch(origin + '/readyz', { headers: { authorization: 'Bearer ' + secret } })).json();
  assert.equal(ready.ok, true);
  assert.match(ready.browserVersionMajor, /^\d+$/);
  const response = await fetch(origin + '/render', { method: 'POST',
    headers: { authorization: 'Bearer ' + secret, 'content-type': 'application/json' },
    body: JSON.stringify({ url: notice }) });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.status, 200);
  assert.equal(result.finalUrl, notice);
  assert.match(result.html, /<article>Current retention period: 30 days\.<\/article>/);
  assert.deepEqual(requests, ['document', 'script']);
});
