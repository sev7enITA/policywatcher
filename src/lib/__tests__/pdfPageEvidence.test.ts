import { describe, expect, it, vi } from 'vitest';
import { load } from 'cheerio';
import { extractPdfPolicyHtml } from '../pdfPolicy';
import { extractEngineBody } from '../engine/acquisition';

const pdf = vi.hoisted(() => ({ pages: [] as unknown[], destroy: vi.fn(async () => undefined) }));
vi.mock('unpdf', () => ({ getDocumentProxy: async () => ({
  numPages: pdf.pages.length,
  getPage: async (page: number) => pdf.pages[page - 1],
  loadingTask: { destroy: pdf.destroy },
}) }));

function item(str: string, y: number, hasEOL = true) {
  return { str, transform: [8, 0, 0, 8, 15, y], height: 8, hasEOL };
}
function page(items: unknown[], annotations: unknown[] = []) {
  return { rotate: 0, view: [0, 0, 600, 800], getTextContent: async () => ({ items }),
    getAnnotations: async () => annotations, cleanup: () => undefined };
}
const pdfBytes = Buffer.from('%PDF- synthetic page model');

describe('page-scoped PDF evidence', () => {
  it('retains the body, verified margin order and visible widgets as distinct evidence', async () => {
    const body = 'This document contains the reviewed main policy clauses and all substantive provisions of the service. '.repeat(3);
    const visible = { subtype: 'Widget', fieldType: 'Tx', rect: [10, 25, 140, 50],
      hasAppearance: true, fieldValue: 'Signed <value>' };
    pdf.pages = [
      page([item('Policy footer', 16), item('1', 16), item(body, 770), item('DocuSign Envelope ID: fixture', 795)],
        [visible, { ...visible, fieldValue: 'off page', rect: [700, 25, 800, 100] },
          { ...visible, fieldValue: 'hidden field', annotationFlags: 32 }]),
      page([]),
    ];
    const html = await extractPdfPolicyHtml(pdfBytes);
    const $ = load(html);
    expect($('section').map((_, node) => $(node).attr('data-pw-pdf-page')).get()).toEqual(['1', '2']);
    const parts = $('section').first().find('p').map((_, node) => $(node).text()).get();
    expect(parts).toEqual(['DocuSign Envelope ID: fixture', body.trim(), 'Signed <value>', 'Policy footer', '1']);
    expect($('[data-pw-pdf-widget]').length).toBe(1);
    const artifact = extractEngineBody(html, 'https://example.org/terms.pdf');
    expect(artifact.pdfPages).toMatchObject([
      { page: 1, backend: 'pdfjs', widgetCount: 1, textSha256: expect.stringMatching(/^[0-9a-f]{64}$/) },
      { page: 2, backend: 'pdfjs', widgetCount: 0, chars: 0 },
    ]);
    expect(artifact.extraction?.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ reason: 'pdf_widget_reading_order_unreviewed', target: '1' }),
      expect.objectContaining({ reason: 'pdf_page_text_missing', target: '2' }),
    ]));
  });
});
