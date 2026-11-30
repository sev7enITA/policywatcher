import { createHash } from 'node:crypto';

const MAX_PAGES = 250;
const MAX_LINKS = 2000;
const MAX_DESTINATION_CHARS = 2048;
const MAX_LINK_CHARS = 256 * 1024;
const HASH = /^[a-f0-9]{64}$/;
const hash = (value: Uint8Array | string) => createHash('sha256').update(value).digest('hex');

export interface PdfLink {
  page: number;
  destination: string;
  /** PDF user-space rectangle in hundredths of a point. */
  rect: [number, number, number, number];
}

export interface PdfLinkCapture {
  pdfSha256: string;
  pageCount: number;
  links: PdfLink[];
  unresolved: number;
}

export interface ReviewedPdfLinks {
  pdfSha256: string;
  linksSha256: string;
  count: number;
}

function validDestination(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > MAX_DESTINATION_CHARS
    || !/^(?:https?:\/\/|mailto:|tel:)/i.test(value) || value !== value.trim() || /[\x00-\x20\x7f]/u.test(value)) return false;
  const parsed = URL.parse(value);
  return !!parsed && !parsed.username && !parsed.password
    && ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol);
}

function validRectangle(values: unknown): values is PdfLink['rect'] {
  return Array.isArray(values) && values.length === 4
    && values.every(value => Number.isSafeInteger(value) && Math.abs(value) <= 100_000_000)
    // A publisher can embed a valid destination with a zero-area annotation.
    && values[0] <= values[2] && values[1] <= values[3];
}

/** Sort the complete occurrence list, including duplicates, independently of parser traversal order. */
export function pdfLinksDigest(capture: Pick<PdfLinkCapture, 'pageCount' | 'links'>): string {
  const occurrences = capture.links.map(({ page, destination, rect }) => JSON.stringify([page, destination, ...rect])).sort();
  return hash(JSON.stringify([1, capture.pageCount, occurrences]));
}

export function parseReviewedPdfLinks(value: unknown): ReviewedPdfLinks {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid_reviewed_pdf_links');
  const fields = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(fields).length !== 3 || !['pdfSha256', 'linksSha256', 'count'].every(key => fields[key] && Object.hasOwn(fields[key], 'value'))) {
    throw new Error('invalid_reviewed_pdf_links');
  }
  const { pdfSha256, linksSha256, count } = value as ReviewedPdfLinks;
  if (typeof pdfSha256 !== 'string' || typeof linksSha256 !== 'string' || !HASH.test(pdfSha256) || !HASH.test(linksSha256)
    || !Number.isSafeInteger(count) || count < 0 || count > MAX_LINKS) throw new Error('invalid_reviewed_pdf_links');
  return { pdfSha256, linksSha256, count };
}

/** Inspect retained publisher bytes. Targets are inert evidence and are never loaded here. */
export async function readPdfExternalLinks(bytes: Uint8Array): Promise<PdfLinkCapture | undefined> {
  if (bytes.byteLength > 5_000_000 || new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') return undefined;
  const { getDocumentProxy } = await import('unpdf');
  const pdfSha256 = hash(bytes);
  const pdf = await getDocumentProxy(new Uint8Array(bytes), { useSystemFonts: false, enableXfa: false });
  try {
    if (pdf.numPages < 1 || pdf.numPages > MAX_PAGES) return undefined;
    const links: PdfLink[] = [];
    let unresolved = 0;
    let destinationChars = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      try {
        for (const annotation of await page.getAnnotations({ intent: 'any' })) {
          if (annotation.subtype !== 'Link') continue;
          // A local GoTo destination carries no external URI.
          if (annotation.unsafeUrl === undefined && annotation.url === undefined
            && (Array.isArray(annotation.dest) || typeof annotation.dest === 'string')
            && annotation.action === undefined && annotation.actions === undefined) continue;
          const destination = annotation.unsafeUrl ?? annotation.url;
          const rect = Array.isArray(annotation.rect) && annotation.rect.every(Number.isFinite)
            ? annotation.rect.map((value: number) => Math.round(value * 100)) : null;
          if (annotation.action === undefined && annotation.actions === undefined && validDestination(destination) && validRectangle(rect)) {
            links.push({ page: pageNumber, destination, rect });
            destinationChars += destination.length;
          } else unresolved++;
          if (links.length + unresolved > MAX_LINKS || destinationChars > MAX_LINK_CHARS) return undefined;
        }
      } finally { page.cleanup(); }
    }
    return { pdfSha256, pageCount: pdf.numPages, links, unresolved };
  } finally { await pdf.loadingTask.destroy(); }
}

export function pdfLinkHold(expected: ReviewedPdfLinks | undefined, capture: PdfLinkCapture | undefined,
  bytesSha256: string | undefined): string | null {
  if (!capture || !bytesSha256 || capture.pdfSha256 !== bytesSha256
    || !Number.isSafeInteger(capture.pageCount) || capture.pageCount < 1 || capture.pageCount > MAX_PAGES
    || !Number.isSafeInteger(capture.unresolved) || capture.unresolved < 0
    || !Array.isArray(capture.links) || capture.links.length > MAX_LINKS
    || capture.links.some(link => !link || !Number.isSafeInteger(link.page) || link.page < 1 || link.page > capture.pageCount
      || !validDestination(link.destination) || !validRectangle(link.rect))
    || capture.links.reduce((size, link) => size + link.destination.length, 0) > MAX_LINK_CHARS) return 'pdf_link_evidence_unavailable';
  if (capture.unresolved) return 'pdf_link_annotation_unresolved';
  if (!expected) return 'pdf_link_inventory_missing';
  if (expected.pdfSha256 !== bytesSha256 || capture.links.length !== expected.count
    || pdfLinksDigest(capture) !== expected.linksSha256) return 'pdf_link_inventory_mismatch';
  return null;
}
