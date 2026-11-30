import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import https from 'node:https';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { gzipSync } from 'node:zlib';
import { extractPdfPolicyHtml } from '../pdfPolicy';
import { acquireEngineTransport, decodeBoundedDocumentBody, scrapePolicyText, validateContent } from '../scraper';
import { createShadowSession, type ShadowReceipt } from '../adaptiveAcquisition/shadow';
import { digest, type RawCapture } from '../adaptiveAcquisition/evidence';

import { pdfDocument } from './fixtures/pdfDocument';
import { pdfLinkHold, pdfLinksDigest, readPdfExternalLinks } from '../engine/pdfLinks';

const document = (text: string) => pdfDocument([text]);

describe('official PDF policy ingestion', () => {
  it('extracts text without interpreting document markup', async () => {
    const html = await extractPdfPolicyHtml(document('Privacy policy: <script>personal data & rights</script>'));
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('personal data &amp; rights');
  });
  it('supports compressed CDN PDFs and applies the shared evidence validation', async () => {
    const content = 'Privacy Policy. We collect personal data and process your information. You have rights to deletion. Contact us about data protection. '.repeat(8);
    const pdf = document(content);
    const html = await decodeBoundedDocumentBody(gzipSync(pdf), 'gzip', 'application/pdf');
    const binaryHtml = await decodeBoundedDocumentBody(pdf, '', 'application/octet-stream');
    expect(binaryHtml).toBe(html);
    expect(await decodeBoundedDocumentBody(gzipSync(pdf), 'gzip', 'application/octet-stream', true)).toBe(html);
    const result = await validateContent(html);
    expect(result.ok).toBe(true);
    const short = await validateContent(await extractPdfPolicyHtml(document('Welcome')));
    expect(short.ok).toBe(false);
  });
  it('binds native URI occurrences to page geometry and never turns them into active HTML', async () => {
    const url = 'https://example.org/privacy?version=1&region=eu';
    const texts = ['Published content scoped to the first page.', 'The terminal statement remains in the same position.'];
    const positions = [{ page: 1, destination: url }, { page: 1, destination: url }, { page: 2, destination: url, rect: [15, 100, 15, 100] as [number, number, number, number] }];
    const pdf = pdfDocument(texts, positions);
    const capture = (await readPdfExternalLinks(pdf))!;
    expect(capture).toMatchObject({ pageCount: 2, unresolved: 0, links: [
      { page: 1, destination: url, rect: [3000, 68000, 10000, 70500] },
      { page: 1, destination: url, rect: [3000, 68000, 10000, 70500] },
      { page: 2, destination: url, rect: [1500, 10000, 1500, 10000] },
    ] });
    const reviewed = { pdfSha256: capture.pdfSha256, count: 3, linksSha256: pdfLinksDigest(capture) };
    expect(pdfLinkHold(reviewed, capture, capture.pdfSha256)).toBeNull();
    expect(pdfLinkHold(undefined, capture, capture.pdfSha256)).toBe('pdf_link_inventory_missing');
    expect(pdfLinkHold(reviewed, undefined, capture.pdfSha256)).toBe('pdf_link_evidence_unavailable');
    expect(pdfLinkHold(reviewed, capture, '0'.repeat(64))).toBe('pdf_link_evidence_unavailable');
    const [first, second, last] = capture.links;
    for (const links of [
      [first, last], [first, second, last, last], [first, second, { ...last, page: 1 }],
      [first, second, { ...last, destination: url.replace('version=1', 'version=2') }],
      [first, second, { ...last, rect: [3001, 68000, 10000, 70500] as typeof last.rect }],
    ]) {
      expect(pdfLinkHold(reviewed, { ...capture, links }, capture.pdfSha256)).toBe('pdf_link_inventory_mismatch');
    }
    expect(await extractPdfPolicyHtml(pdf)).toBe(await extractPdfPolicyHtml(pdfDocument(texts)));
    const unsupported = (await readPdfExternalLinks(pdfDocument(texts, [{ page: 1, destination: 'javascript:void(0)' }])))!;
    expect(unsupported.unresolved).toBe(1);
    expect(pdfLinkHold(undefined, unsupported, unsupported.pdfSha256)).toBe('pdf_link_annotation_unresolved');
  });
  it('rejects malformed, oversized and non-PDF binary payloads', async () => {
    await expect(extractPdfPolicyHtml(Buffer.from('not a pdf'))).rejects.toThrow('invalid_pdf_signature');
    await expect(extractPdfPolicyHtml(Buffer.from('%PDF- broken'))).rejects.toThrow();
    await expect(extractPdfPolicyHtml(new Uint8Array(5_000_001))).rejects.toThrow('pdf_body_too_large');
    await expect(decodeBoundedDocumentBody(Buffer.from('binary'), '', 'application/octet-stream')).rejects.toThrow('unsupported_content_type');
    await expect(decodeBoundedDocumentBody(Buffer.from('<html>Error</html>'), '', 'application/pdf')).rejects.toThrow('invalid_pdf_signature');
  });
  it('retains unchanged HTML decoding', async () => {
    const html = '<html><body>Privacy &amp; data</body></html>';
    expect(await decodeBoundedDocumentBody(gzipSync(html), 'gzip', 'text/html; charset=utf-8')).toBe(html);
  });
  it('rejects HTML from a declared PDF while preserving HTTP status and refusing rendered HTML', async () => {
    const url = 'https://8.8.8.8/legal/privacy.pdf?version=1';
    const request = vi.spyOn(https, 'request').mockImplementation(((_options, onResponse) => {
      const response = Object.assign(new EventEmitter(), { headers: { 'content-type': 'text/html' }, statusCode: 200 });
      const req = Object.assign(new EventEmitter(), { end: () => queueMicrotask(() => {
        onResponse(response as unknown as IncomingMessage);
        response.emit('data', Buffer.from('<html><main>HTML returned from a PDF URL.</main></html>'));
        response.emit('end');
      }) });
      return req as unknown as ClientRequest;
    }) as typeof https.request);
    try {
      expect(await acquireEngineTransport(url, 'direct')).toMatchObject({
        ok: false, html: '', status: 200, error: 'expected_pdf_received_non_pdf', finalUrl: url,
      });
      expect(await acquireEngineTransport(url, 'rendered')).toMatchObject({ ok: false, error: 'pdf_requires_http_capture' });
      expect(request).toHaveBeenCalledTimes(1);
    } finally { request.mockRestore(); }
  });
  it('retains PDF extraction lineage and baseline output during private shadow replay', async () => {
    vi.stubEnv('POLICYWATCHER_EXTRACTION_GUARD', '1');
    try {
      const url = 'https://8.8.8.8/legal/privacy.pdf';
      const content = 'Privacy Policy. We collect personal data and process your information. You have rights to deletion. Contact us about data protection. '.repeat(8);
      const html = await decodeBoundedDocumentBody(document(content), '', 'application/pdf');
      const options = { controlledFallbacks: { skipDelays: true, direct: async () => ({ ok: true, html, status: 200, finalUrl: url, error: '' }) } };
      const baseline = await scrapePolicyText(url, options);
      let saved: { capture: RawCapture; receipt: ShadowReceipt } | undefined;
      const session = createShadowSession({ runId: 'pdf-baseline', provenance: { test: digest('pdf-baseline') },
        config: { schemaVersion: 1, mode: 'shadow', maxObservations: 1,
          targets: [{ url, language: 'en', jurisdiction: 'EU' }],
          recipes: [{ schemaVersion: 1, id: 'article', revision: 1, scope: { origin: 'https://8.8.8.8', pathPrefix: '/legal', language: 'en', jurisdiction: 'EU' }, rootSelector: 'article' }] },
        persist: async (capture, receipt) => { saved = { capture, receipt }; } });
      const result = await session.scrape(url, options);
      expect(result.status).toBe('ok');
      expect(result.extraction).toEqual(baseline.extraction);
      expect(result.extraction?.input).toBe(html);
      expect(result.text).toBe(baseline.text); expect(result.hash).toBe(baseline.hash);
      expect(result).not.toHaveProperty('rawCaptureSummary');
      expect(saved?.capture.bodyKind).toBe('decoded_document_html');
      expect(saved?.receipt.baseline.agreement).toBe('accepted_match');
      expect(saved?.receipt.livePromotionAllowed).toBe(false);
      expect(await session.close()).toMatchObject({ attempted: 1, persisted: 1, baselineMismatches: 0 });
    } finally { vi.unstubAllEnvs(); }
  });
});
