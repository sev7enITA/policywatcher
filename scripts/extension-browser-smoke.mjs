#!/usr/bin/env node

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extensionPath = join(repositoryRoot, 'browser-extension');
const releaseVersion = JSON.parse(readFileSync(join(repositoryRoot, 'package.json'), 'utf8')).version;
const profilePath = mkdtempSync(join(tmpdir(), 'policywatcher-extension-profile-'));
const evidencePath = process.env.POLICYWATCHER_EVIDENCE_DIR
  ? resolve(process.env.POLICYWATCHER_EVIDENCE_DIR)
  : mkdtempSync(join(tmpdir(), 'policywatcher-extension-evidence-'));
const startedAt = new Date();
let context;

function assertRuntimeSources() {
  for (const file of ['manifest.json', 'popup.html', 'popup.js', 'service-worker.js']) {
    assert.ok(existsSync(join(extensionPath, file)), `Missing extension runtime source: ${file}`);
  }
}

try {
  assertRuntimeSources();
  mkdirSync(evidencePath, { recursive: true });
  context = await chromium.launchPersistentContext(profilePath, {
    channel: 'chromium',
    headless: true,
    timezoneId: 'Europe/Rome',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });

  const serviceWorker = context.serviceWorkers()[0]
    || await context.waitForEvent('serviceworker', { timeout: 15_000 });
  const extensionId = new URL(serviceWorker.url()).hostname;
  assert.match(extensionId, /^[a-p]{32}$/, 'Chromium did not assign a valid extension ID');

  const page = await context.newPage();
  if (process.env.POLICYWATCHER_POPUP_COVERAGE) {
    await page.coverage.startJSCoverage({ resetOnNavigation: false });
  }
  await page.setViewportSize({ width: 390, height: 650 });
  await page.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded' });

  await page.locator('#disclosure-view').waitFor({ state: 'visible' });
  await page.getByText('BETA', { exact: true }).first().waitFor({ state: 'visible' });
  await page.locator('#continue-button').click();
  await page.locator('#capture-view').waitFor({ state: 'visible' });
  await page.locator('#manual-button').click();
  await page.locator('#review-view').waitFor({ state: 'visible' });
  await page.locator('#manual-confirmation').waitFor({ state: 'visible' });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#review-view')).opacity === '1');

  const screenshotPath = join(evidencePath, 'extension-popup-smoke.png');
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await page.locator('[data-lang="en"]').click();
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  await page.locator('#beta-info-button').click();
  await page.locator('#beta-info-panel').waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await page.locator('#beta-info-panel').waitFor({ state: 'hidden' });
  // A local receipt exercises the popup without delivering any inquiry.
  await page.evaluate(() => {
    chrome.runtime.sendMessage = (message, respond) => {
      if (message.type !== 'POLICYWATCHER_QUERY' || message.payload.sourceUrl !== 'https://example.test/privacy') {
        respond({ status: 400, ok: false });
        return;
      }
      respond({ status: 200, ok: true, payload: {
        state: 'matched', company: { name: 'Example' }, portfolio: { totalMonitoredSources: 1, policyTypesReviewed: ['privacy'] },
        changes: [{ policy: { name: 'Privacy policy' }, tldrEn: 'The notice retention period changed.' }],
      } });
    };
  });
  await page.locator('#submit-button').click();
  assert.ok(await page.locator('#form-error').textContent(), 'A manual inquiry needs a clue');
  await page.locator('#company-name').fill('Example');
  await page.locator('#source-url').fill('https://example.test/privacy?lang=en#notice');
  await page.locator('#submit-button').click();
  await page.locator('#result-view').waitFor({ state: 'visible' });
  assert.match(await page.locator('.evidence-item').innerText(), /The notice retention period changed/);

  // The host extension API supplies the receipt. Review, retry and candidate
  // selection below use the same event handlers as an installed popup.
  for (const [receipt, headline] of [
    [{ status: 429 }, /too many recent checks/i],
    [{ status: 503 }, /storage/i],
    [{ networkError: true }, /unreachable/i],
    [{ status: 500 }, /try again later/i],
    [{ ok: true, payload: { state: 'queued', reference: 'review-17' } }, /review|queued/i],
    [{ ok: true, payload: { state: 'monitored_no_verified_change', company: { name: 'Sample' }, reference: 'record-21' } }, /comparison not yet verified/i],
    [{ ok: true, payload: { state: 'ambiguous', candidates: [{ name: 'Sample One' }] } }, /compan|match/i],
  ]) {
    await page.locator('[data-back="review"]').click();
    await page.evaluate(value => {
      chrome.runtime.sendMessage = (_message, respond) => respond(value);
    }, receipt);
    await page.locator('#submit-button').click();
    await page.locator('#result-view').waitFor({ state: 'visible' });
    assert.match(await page.locator('.result-headline').innerText(), headline);
    if (receipt.payload?.reference) {
      assert.equal(await page.locator('.reference code').innerText(), receipt.payload.reference);
    }
  }
  await page.getByRole('button', { name: 'Check this company: Sample One' }).click();
  assert.equal(await page.locator('#company-name').inputValue(), 'Sample One');

  await page.locator('[data-back="capture"]').click();
  await page.evaluate(() => { chrome.tabs.query = async () => []; });
  const scan = page.locator('#scan-button');
  const scanStatus = page.locator('#scan-status');
  await scan.click();
  await scanStatus.filter({ hasText: 'This tab cannot be inspected' }).waitFor();
  await page.evaluate(() => {
    chrome.tabs.query = async () => [{ id: 8, url: 'https://example.test/privacy' }];
    chrome.scripting.executeScript = async () => { throw new Error('Tab closed during selection'); };
  });
  await scan.click();
  await scanStatus.filter({ hasText: 'No text was sent' }).waitFor();
  await page.evaluate(() => {
    chrome.scripting.executeScript = async ({ target }) => {
      if (target.tabId !== 8) throw new Error('Unexpected tab');
      return [{ result: {
        companyName: 'Sample Capture', senderDomain: 'example.test', sourceUrl: 'https://example.test/privacy',
        policyTypes: ['privacy'], sourceKind: 'page', confidence: 'medium', rawDiscarded: true,
      } }];
    };
  });
  await scan.click();
  await page.locator('#review-view').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#company-name').inputValue(), 'Sample Capture');
  assert.equal(await page.locator('#sender-domain').inputValue(), 'example.test');

  // Inspect a local synthetic article with the real capture function. Only
  // normalised clues may leave it, including when a selection is active.
  const clues = await page.evaluate(() => {
    const article = document.createElement('article');
    const heading = document.createElement('p');
    heading.innerText = 'From: Sample Company <notices@example.test>\nDate: December 1, 2026';
    const notice = document.createElement('p');
    notice.textContent = 'Our privacy and cookie notice is effective December 7 2026. Private fixture sentence.';
    const link = document.createElement('a');
    link.href = 'https://example.test/privacy?lang=en#notice';
    link.textContent = 'Privacy notice';
    article.append(heading, notice, link);
    document.body.replaceChildren(article);
    const selection = window.getSelection();
    selection.selectAllChildren(notice);
    return inspectPageLocally();
  });
  assert.equal(clues.sourceKind, 'selection');
  assert.equal(clues.companyName, 'Sample Company');
  assert.equal(clues.senderDomain, 'example.test');
  assert.equal(clues.sourceUrl, 'https://example.test/privacy');
  assert.equal(clues.noticeDate, '2026-12-01');
  assert.equal(clues.effectiveDate, '2026-12-07');
  assert.ok(clues.policyTypes.includes('privacy') && clues.policyTypes.includes('cookies'));
  assert.equal(clues.rawDiscarded, true);
  assert.ok(!JSON.stringify(clues).includes('Private fixture sentence'));

  if (process.env.POLICYWATCHER_POPUP_COVERAGE) {
    const scripts = await page.coverage.stopJSCoverage();
    const popup = scripts.find(entry => entry.url === `chrome-extension://${extensionId}/popup.js`);
    assert.ok(popup?.functions.length, 'Expected executed popup.js coverage');
    writeFileSync(process.env.POLICYWATCHER_POPUP_COVERAGE, JSON.stringify({ result: [popup] }));
  }
  const evidence = {
    product: 'PolicyWatcher Browser Extension',
    channel: 'beta',
    releaseVersion,
    manifestVersion: await page.evaluate(() => chrome.runtime.getManifest().manifest_version),
    extensionVersion: await page.evaluate(() => chrome.runtime.getManifest().version),
    extensionId,
    browserVersion: await context.browser()?.version(),
    checks: {
      serviceWorkerLoaded: true,
      disclosureRendered: true,
      betaLabelVisible: true,
      captureFlowOpened: true,
      manualReviewOpened: true,
      privacyBoundaryVisible: true,
      manualClueRequired: true,
      localReceiptRendered: true,
    },
    startedAt: startedAt.toISOString(),
    completedAt: new Date().toISOString(),
    screenshot: screenshotPath,
  };
  writeFileSync(join(evidencePath, 'extension-popup-smoke.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  await context?.close();
  rmSync(profilePath, { recursive: true, force: true });
}
