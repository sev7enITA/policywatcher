import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const MAX_PDF_PAGES = 250;
const MAX_PDF_TEXT = 5_000_000;
const UNREADABLE_GLYPH = /[\u0000\uFFFD]/u;

const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

let pdfiumLoader: Promise<Awaited<ReturnType<typeof import('@embedpdf/pdfium').init>>> | undefined;

async function recoverPdfPages(bytes: Uint8Array, indexes: number[], expectedPages: number) {
  pdfiumLoader ??= import('@embedpdf/pdfium').then(async ({ init }) => {
    const resolve = createRequire(import.meta.url).resolve;
    // The pinned package ships the fallback. A missing asset leaves the page
    // in review, including when outbound network access is unavailable.
    const wasmFile = resolve('@embedpdf/pdfium/pdfium.wasm');
    const runtime = await init({ wasmBinary: await readFile(wasmFile) });
    runtime.PDFiumExt_Init();
    return runtime;
  }).catch(error => {
    pdfiumLoader = undefined;
    throw error;
  });
  const engine = await pdfiumLoader;
  const { pdfium } = engine;
  // The generated module exposes this runtime view but omits it from its type declaration.
  const heap = pdfium as typeof pdfium & { HEAPU8: Uint8Array };
  const filePtr = pdfium.wasmExports.malloc(bytes.length);
  if (!filePtr) throw new Error('pdf_allocation_failed');
  try {
    heap.HEAPU8.set(bytes, filePtr);
    const document = engine.FPDF_LoadMemDocument(filePtr, bytes.length, '');
    if (!document) throw new Error('pdf_alternate_parser_unavailable');
    try {
      if (engine.FPDF_GetPageCount(document) !== expectedPages) throw new Error('pdf_page_count_disagreement');
      const decoder = new TextDecoder('utf-16le', { fatal: true });
      let remaining = MAX_PDF_TEXT;
      return indexes.map(index => {
        const page = engine.FPDF_LoadPage(document, index);
        if (!page) return '';
        try {
          const textPage = engine.FPDFText_LoadPage(page);
          if (!textPage) return '';
          try {
            const count = engine.FPDFText_CountChars(textPage);
            if (count <= 0) return '';
            if (count > remaining) throw new Error('pdf_text_too_large');
            remaining -= count;
            const resultPtr = pdfium.wasmExports.malloc((count + 1) * 2);
            if (!resultPtr) return '';
            try {
              const written = engine.FPDFText_GetText(textPage, 0, count, resultPtr);
              if (written <= 1 || written > count + 1) return '';
              return decoder.decode(heap.HEAPU8.subarray(resultPtr, resultPtr + (written - 1) * 2));
            } finally {
              pdfium.wasmExports.free(resultPtr);
            }
          } finally {
            engine.FPDFText_ClosePage(textPage);
          }
        } finally {
          engine.FPDF_ClosePage(page);
        }
      });
    } finally {
      engine.FPDF_CloseDocument(document);
    }
  } finally {
    pdfium.wasmExports.free(filePtr);
  }
}

type Widget = { fieldValue?: unknown; fieldType?: unknown; subtype?: unknown; hasAppearance?: unknown;
  hidden?: unknown; noView?: unknown; rect?: unknown; annotationFlags?: unknown };

function visibleWidgetValues(annotations: Widget[], bounds: number[]) {
  return annotations.filter(item => item.subtype === 'Widget' && item.fieldType === 'Tx'
      && item.hasAppearance === true && !item.hidden && !item.noView
      && !(typeof item.annotationFlags === 'number' && (item.annotationFlags & (1 | 2 | 32)))
      && Array.isArray(item.rect) && item.rect.length === 4 && item.rect.every(Number.isFinite)
      && item.rect[2] > Math.max(item.rect[0], bounds[0]) && item.rect[3] > Math.max(item.rect[1], bounds[1])
      && item.rect[0] < bounds[2] && item.rect[1] < bounds[3]
      && typeof item.fieldValue === 'string' && item.fieldValue.trim())
    .map(item => (item.fieldValue as string).trim());
}

function paragraphs(text: string) {
  return text.split(/\r\n|\r|\n/u).map(line => line.replace(/[^\S\n]+/gu, ' ').trim())
    .filter(Boolean).map(line => `<p>${escape(line)}</p>`).join('');
}

/** Preserve page boundaries and surface ambiguous extraction evidence on the capture. */
export async function extractPdfPolicyHtml(bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > 5_000_000) throw new Error('pdf_body_too_large');
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw new Error('invalid_pdf_signature');
  // Give PDF.js a private copy. Parser transfer must not affect the retained bytes.
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(bytes), { useSystemFonts: false, enableXfa: false });
  try {
    if (pdf.numPages > MAX_PDF_PAGES) throw new Error('pdf_page_limit_exceeded');
    const pages: { text: string; widgets: string[]; lineOrderUncertain: boolean; header: string; footer: string; backend: 'pdfjs' | 'pdfium' }[] = [];
    let size = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      try {
        const content = await page.getTextContent();
        const items = content.items.filter(item => 'str' in item);
        const firstBody = page.rotate === 0 ? items.findIndex(item => item.str.trim() && item.transform[5] > page.view[1] + 52) : -1;
        const margin = firstBody > 0 ? items.slice(0, firstBody) : [];
        // Some PDFs emit a bottom margin first. Move it only when the visible
        // prefix includes a page numeral. Low substantive text later in the
        // stream remains a document line, even when it is near the same edge.
        const footer = page.view[3] - page.view[1] >= 250 && margin.some(item =>
          /^(?:\d{1,3}|Page \d+ of \d+)$/i.test(item.str.trim()))
          ? margin.map(item => item.str + (item.hasEOL ? '\n' : '')).join('') : '';
        let text = '';
        let header = '';
        let previous: { y: number; height: number } | undefined;
        let lineOrderUncertain = false;
        for (const item of footer ? items.slice(firstBody) : items) {
          const y = item.transform[5];
          const content = item.str + (item.hasEOL ? '\n' : '');
          // An envelope identifier belongs before the body only when it lies
          // in the physical top band.
          if (page.rotate === 0 && /^DocuSign Envelope ID:/i.test(item.str.trim()) && y > page.view[3] - 30) {
            header += content + '\n';
            continue;
          }
          if (item.str.trim() && previous && Number.isFinite(y)) {
            const gap = y - previous.y;
            const height = Math.max(item.height, previous.height, 1);
            if (Math.abs(gap) > height * 1.5 && !text.endsWith('\n')) text += '\n';
            if (gap > height * 5) lineOrderUncertain = true;
          }
          text += content;
          if (item.str.trim() && Number.isFinite(y)) previous = { y, height: item.height };
        }
        const widgets = visibleWidgetValues(await page.getAnnotations({ intent: 'display' }), page.view);
        size += text.length + header.length + footer.length + widgets.reduce((total, value) => total + value.length, 0);
        if (size > MAX_PDF_TEXT) throw new Error('pdf_text_too_large');
        pages.push({ text, widgets, header, footer, lineOrderUncertain, backend: 'pdfjs' });
      } finally {
        page.cleanup();
      }
    }

    const corrupt = pages.flatMap((page, index) => UNREADABLE_GLYPH.test(page.text) ? [index] : []);
    if (corrupt.length) {
      try {
        const replacements = await recoverPdfPages(bytes, corrupt, pages.length);
        for (const [i, index] of corrupt.entries()) {
          const text = replacements[i];
          if (text.trim() && !UNREADABLE_GLYPH.test(text)) {
            size += text.length - pages[index].text.length;
            // PDFium supplies the entire page, including its margin text.
            pages[index] = { ...pages[index], text, header: '', footer: '', backend: 'pdfium' };
          }
        }
      } catch {
        // Keep the first extraction and an explicit hold when the second parser fails.
      }
    }
    if (size > MAX_PDF_TEXT) throw new Error('pdf_text_too_large');
    if (!pages.some(page => page.text.trim() || page.widgets.length)) throw new Error('pdf_has_no_extractable_text');
    const content = pages.map((page, index) => {
      const issues = [
        ...(UNREADABLE_GLYPH.test(page.text) ? ['pdf_unreadable_glyph'] : []),
        ...(!page.text.trim() ? ['pdf_page_text_missing'] : []),
        ...(UNREADABLE_GLYPH.test(page.header + page.footer + page.widgets.join('')) ? ['pdf_unreadable_glyph'] : []),
        ...(page.widgets.length ? ['pdf_widget_reading_order_unreviewed'] : []),
        ...(page.lineOrderUncertain ? ['pdf_line_order_unreviewed'] : []),
        ...(page.backend === 'pdfium' ? ['pdf_alternate_reading_order_unreviewed'] : []),
      ];
      return `<section data-pw-pdf-page="${index + 1}" data-pw-pdf-backend="${page.backend}"${issues.length ? ` data-pw-pdf-issues="${issues.join(' ')}"` : ''}>${paragraphs(page.header)}${paragraphs(page.text)}${page.widgets.map(value => `<p data-pw-pdf-widget="true">${escape(value)}</p>`).join('')}${paragraphs(page.footer)}</section>`;
    }).join('');
    return `<html><body><article>${content}</article></body></html>`;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
export const PDF_FORMAT_MISMATCH = 'expected_pdf_received_non_pdf';

export function isPdfSource(url: string): boolean {
  return URL.canParse(url) && /\.pdf$/i.test(new URL(url).pathname);
}
