import { load } from 'cheerio';
import { createHash, randomUUID } from 'node:crypto';
import { isTag, type AnyNode, type Element } from 'domhandler';
import { acquireEngineAttachment, acquireEngineTransport, hasLiveHostDrift, hasLivePathDrift, extractPolicyText, policyFragmentFailure, detectBlockPage, detectSoft404, TransportIntegrityError, type TransportResult, type TransportProof } from '../scraper';
import { isPdfSource, PDF_FORMAT_MISMATCH } from '../pdfPolicy';
import { db } from '../db';
import { digest, normalized, structureDocument, assessDocument, type SourceContract, type StructuredDocument } from './document';
import { DAILY_MS, putArtifact, readArtifact, type TaskInput, type Tx } from './store';
import type { AttachmentCapture, CoverageReceipt, PdfPageEvidence } from './coverage';
import { matchReviewedDocumentScope } from './reviewedDocumentScope';
import { applyReviewedPdfPositions, normalizedPdfTextSha256, projectReviewedPdfStructure, type PdfPageInput } from './reviewedPdfStructure';
import { readPositionedPdfPages } from '../pdfPolicy';
import { readPdfExternalLinks, type PdfLinkCapture } from './pdfLinks';

export interface CaptureBody {
  html: string; document: StructuredDocument; language?: string;
  captureId?: string; linkBaseUrl?: string; attachments?: AttachmentCapture[]; attachmentErrors?: Array<{ url: string; reason: string }>;
  transportProof?: TransportProof;
  pdfPages?: PdfPageEvidence[];
  pdfLinks?: PdfLinkCapture;
  entity?: { artifactId: string; sha256: string };
  extraction?: { retainedDisclosureIds: string[]; retainedDocumentHeaders: number; restoredTitleFromDom: boolean; retainedUnstructuredRuns?: number; issues?: Array<{ reason: string; target: string | null; chars: number }>;
    reviewedDocumentScopeHash?: string; reviewedHeaderMetadataHash?: string; reviewedExclusionHash?: string;
    appliedExclusions?: Array<{ selector: string; htmlSha256: string; reviewNote: string }> };
}
export interface Observation {
  artifactId: string | null; observedAt: string; source: string; httpStatus: number; finalUrl: string;
  notModified: boolean; eligible: boolean; reasons: string[]; retryAfterMs?: number;
  coverage?: CoverageReceipt; transportProof?: TransportProof;
  diagnostics: Array<{ source: string; status: number; reason: string; transportProof?: TransportProof }>;
  cache?: { key: string; etag: string | null; lastModified: string | null; profileHash: string };
}

function readPdfPages(source: ReturnType<typeof load>): PdfPageInput[] {
  const pages: PdfPageInput[] = [];
  const sections = source('article > section[data-pw-pdf-page]');
  if (sections.length > 250) return [];
  for (const section of sections.toArray()) {
    const node = source(section);
    const page = Number(node.attr('data-pw-pdf-page'));
    const backend = node.attr('data-pw-pdf-backend');
    if (page !== pages.length + 1 || (backend !== 'pdfjs' && backend !== 'pdfium')
      || node.contents().toArray().some(part => !source(part).is('p') && source(part).text().trim())) return [];
    const text = node.children('p').map((_, part) => source(part).text()).get().join('\n');
    pages.push({ page, backend, text, textSha256: digest(text), normalizedTextSha256: normalizedPdfTextSha256(text),
      widgetCount: node.children('p[data-pw-pdf-widget="true"]').length,
      issues: (node.attr('data-pw-pdf-issues') || '').split(' ').filter(Boolean) });
  }
  return pages;
}
/** Called only inside a fenced baseline/unchanged commit, never for an unconfirmed candidate. */
export async function saveRepresentation(tx: Tx, observation: Observation) {
  if (!observation.cache || !observation.artifactId) return;
  const { key, ...validators } = observation.cache;
  const data = { ...validators, artifactId: observation.artifactId, validatedAt: new Date(), expiresAt: new Date(Date.now() + 7 * DAILY_MS) };
  await tx.engineHttpCache.upsert({ where: { key }, create: { key, ...data }, update: data });
}
export type Transport = typeof acquireEngineTransport;

const svgIconAttributes = new Set(['xmlns', 'width', 'height', 'viewBox', 'fill', 'class', 'aria-hidden', 'focusable']);
const svgPathAttributes = new Set(['d', 'fill', 'fill-rule', 'clip-rule']);
const inertSvgPaint = (value: string | undefined) => value === undefined || /^(?:[a-z]+|#[a-f0-9]{3,8}|var\(--[a-z0-9-]+\))$/i.test(value);

/** A reviewed path-only icon carries no text, reference or interactive behavior. */
function isInertHeaderIcon($: ReturnType<typeof load>, icon: Element): boolean {
  const element = $(icon);
  const paths = element.children().toArray();
  return icon.attribs['aria-hidden'] === 'true' && [undefined, 'false'].includes(icon.attribs.focusable)
    && [undefined, 'http://www.w3.org/2000/svg'].includes(icon.attribs.xmlns)
    && Object.keys(icon.attribs).every(name => svgIconAttributes.has(name)) && inertSvgPaint(icon.attribs.fill)
    && !element.text().trim() && paths.length > 0
    && paths.every(path => path.name === 'path' && !!path.attribs.d && !$(path).children().length
      && Object.keys(path.attribs).every(name => svgPathAttributes.has(name)) && inertSvgPaint(path.attribs.fill));
}
/** Preserve document semantics before the shared boilerplate normalizer runs.
 * Collapsed content is retained only when a disclosure control in the document
 * explicitly references its unique ID. Unrelated hidden DOM stays excluded.
 */
function prepareEngineHtml(html: string, contract?: SourceContract | null) {
  const $ = load(html);
  const scope = 'main, article, [role="main"]';
  const originalIdCounts = new Map<string, number>();
  $('[id]').each((_, e) => { const id = $(e).attr('id')!; originalIdCounts.set(id, (originalIdCounts.get(id) || 0) + 1); });
  const chrome = 'nav, footer, aside, [role="banner"], [role="contentinfo"], [role="dialog"], .cookie-banner, #cookie-banner, .breadcrumb, .breadcrumbs, .nav-menu, #header, #footer, .sidebar';
  const issues: Array<{ reason: string; target: string | null; chars: number }> = [];
  const appliedExclusions: Array<{ selector: string; htmlSha256: string; reviewNote: string }> = [];
  // No blanket waiver: a reviewed UI exclusion stops matching if its DOM changes.
  for (const rule of contract?.reviewedExclusions || []) {
    try {
      const matches = $(rule.selector);
      if (matches.length !== 1) {
        issues.push({ reason: 'reviewed_exclusion_target_changed', target: rule.selector, chars: matches.text().length }); continue;
      }
      const node = matches.first();
      const htmlSha256 = digest($.html(node));
      const headings = node.find('h1,h2,h3,h4,h5,h6').map((_, h) => normalized($(h).text())).get();
      const reviewedDialog = node.is('[role="dialog"]') && rule.dialogHeadings
        && JSON.stringify(headings) === JSON.stringify(rule.dialogHeadings.map(normalized));
      if (node.is('html, body, main, article, [role="main"], [role="article"], h1, h2, h3, h4, h5, h6')
          || node.find('main, article, [role="main"], [role="article"]').length || (headings.length && !reviewedDialog)) {
        issues.push({ reason: 'reviewed_exclusion_document_boundary', target: rule.selector, chars: node.text().length }); continue;
      }
      if (htmlSha256 !== rule.htmlSha256) {
        issues.push({ reason: 'reviewed_exclusion_content_changed', target: rule.selector, chars: node.text().length }); continue;
      }
      appliedExclusions.push({ selector: rule.selector, htmlSha256, reviewNote: rule.reviewNote }); node.remove();
    } catch { issues.push({ reason: 'reviewed_exclusion_selector_invalid', target: rule.selector, chars: 0 }); }
  }
  const approvedMetadata = new Set<AnyNode>();
  const approvedLanguageControls = new Set<AnyNode>();
  const headerPins = contract?.reviewedHeaderMetadata;
  for (const reviewedMetadata of Array.isArray(headerPins) ? headerPins : headerPins ? [headerPins] : []) {
    try {
      const node = $(reviewedMetadata.selector);
      if (node.length !== 1 || approvedMetadata.has(node[0]) || digest($.html(node)) !== reviewedMetadata.htmlSha256) {
        issues.push({ reason: 'reviewed_header_metadata_changed', target: reviewedMetadata.selector, chars: node.text().length });
      } else if (reviewedMetadata.kind === 'authored_header') {
        const inertIcons = new Set(node.find('svg').toArray().filter(icon => isInertHeaderIcon($, icon)));
        const unsupported = 'nav,details,button,input,select,textarea,iframe,form,object,script,style,template,svg,[contenteditable],[hidden],[aria-hidden="true"],[aria-controls],[role="button"],[role="combobox"]';
        if (node.is('header') && node.parents(scope).length && !!node.find('h1,h2,h3').text().trim()
          && !node.closest(`${chrome}, [hidden], [aria-hidden="true"]`).length
          && node.find(unsupported).toArray().every(child => inertIcons.has(child))
          && !node.find('*').add(node).toArray().some(child => isTag(child) && Object.keys(child.attribs).some(name => /^on/i.test(name)))) {
          approvedMetadata.add(node[0]);
        } else {
          issues.push({ reason: 'reviewed_header_metadata_invalid', target: reviewedMetadata.selector, chars: node.text().length });
        }
      } else {
        const header = node.closest('header');
        const groups = node.children('div');
        const pairs = groups.length && groups.length === node.children().length
          ? groups.toArray().map(group => $(group).children().toArray())
          : Array.from({ length: Math.ceil(node.children().length / 2) }, (_, index) => node.children().toArray().slice(index * 2, index * 2 + 2));
        const labels = new Set<string>();
        const acceptedControls: AnyNode[] = [];
        const valid = node.is('dl') && header.parents(scope).length > 0 && header.find('h1').length === 1
          && !node.closest(`${chrome}, [hidden], [aria-hidden="true"]`).length && pairs.length > 0 && pairs.length <= 4
          && !node.find('a,dl,h1,h2,h3,h4,h5,h6,p,ul,ol,table,details,select,textarea,iframe,form,[contenteditable]').length
          && pairs.every(pair => {
            if (pair.length !== 2 || !$(pair[0]).is('dt') || !$(pair[1]).is('dd')) return false;
            const label = normalized($(pair[0]).text());
            const value = $(pair[1]);
            const text = normalized(value.text());
            if (labels.has(label) || !['effective', 'type', 'audience', 'language'].includes(label) || !text || text.length > 80) return false;
            labels.add(label);
            const controls = value.find('button,[role="button"],[role="combobox"],input');
            if (label === 'effective') {
              const date = value.find('time[datetime]');
              return !controls.length && date.length === 1 && Number.isFinite(Date.parse(date.attr('datetime')!))
                && normalized(date.text()) === text;
            }
            if (label !== 'language' || !controls.length) return !controls.length;
            const language = controls.filter('button[role="combobox"][aria-label="Document language"][aria-expanded="false"]');
            const current = controls.filter('input[aria-hidden="true"][value]');
            if (controls.length !== 2 || language.length !== 1 || current.length !== 1
                || normalized(language.text()) !== text || current.attr('value')?.toLowerCase() !== contract?.language) return false;
            acceptedControls.push(language[0]);
            return true;
          })
          && Array.from(node.find('button,[role="button"],[role="combobox"]')).every(control => acceptedControls.includes(control))
          && node.find('input').length === acceptedControls.length;
        if (valid) {
          approvedMetadata.add(node[0]);
          for (const control of acceptedControls) approvedLanguageControls.add(control);
        } else {
          issues.push({ reason: 'reviewed_header_metadata_invalid', target: reviewedMetadata.selector, chars: node.text().length });
        }
      }
    } catch {
      issues.push({ reason: 'reviewed_header_metadata_invalid', target: reviewedMetadata.selector, chars: 0 });
    }
  }
  // Exclusion hashes bind the original DOM; presentation/code text is removed
  // only afterwards, before text-based scope gates and title recovery.
  $('script, style').remove();
  $('[role="dialog"]').each((_, element) => {
    const node = $(element); const chars = node.text().replace(/\s+/g, ' ').trim().length;
    if ((node.parents(scope).length || node.is(scope) || node.find(scope).length) && chars > 0) issues.push({ reason: 'dialog_document_scope_unverified', target: node.attr('id') || null, chars });
  });
  // Tag/class names alone do not prove that text within a legal document is UI.
  // Keep the raw body and hold until an exact, reviewed exclusion resolves it.
  $(`${chrome}, form, iframe, noscript, svg`).not('[role="dialog"]').each((_, element) => {
    const node = $(element); const chars = node.text().replace(/\s+/g, ' ').trim().length;
    if (chars && (node.parents(scope).length || node.is(scope) || node.find(scope).length)) {
      issues.push({ reason: 'removed_document_content_unreviewed', target: node.attr('id') || element.name, chars });
    }
  });
  // UI chrome stays excluded from analysis, but uncertain removals cannot pass.
  $(chrome).remove();
  const retainedDisclosureIds: string[] = [];
  const retainedDisclosureControls = new Set<AnyNode>();
  $('[aria-controls]').each((_, control) => {
    const el = $(control);
    if (el.parents('header, svg').length) return;
    for (const id of (el.attr('aria-controls') || '').split(/\s+/).filter(Boolean)) {
      const targets = $('[id]').filter((__, node) => $(node).attr('id') === id);
      const chars = targets.text().replace(/\s+/g, ' ').trim().length;
      let reason: string | undefined;
      if ((originalIdCounts.get(id) || 0) > 1) reason = 'disclosure_target_ambiguous';
      else if (targets.length !== 1) reason = 'disclosure_target_missing';
      else if (!el.parents(scope).length || !targets.parents(scope).length) reason = 'disclosure_scope_unverified';
      else if (!el.is('button[aria-expanded], a[aria-expanded], [role="button"][aria-expanded]')) reason = 'disclosure_control_unverified';
      if (reason) { issues.push({ reason, target: id, chars }); continue; }
      retainedDisclosureControls.add(control);
      if (targets.attr('aria-hidden') === 'true' && targets.find('p, li, table, blockquote, dt, dd').length) {
        targets.removeAttr('aria-hidden'); retainedDisclosureIds.push(id);
      }
    }
  });
  $('button, [role="button"], select, [role="combobox"]').each((_, element) => {
    const node = $(element); const chars = node.text().replace(/\s+/g, ' ').trim().length;
    const inlineLink = node.is('a[href][role="button"]') && !node.attr('aria-controls');
    if (chars && !inlineLink && !retainedDisclosureControls.has(element) && !approvedLanguageControls.has(element)
        && (node.parents(scope).length || node.is(scope) || node.find(scope).length)) {
      issues.push({ reason: 'interactive_document_content_unreviewed', target: node.attr('id') || element.name, chars });
    }
  });
  $('[aria-hidden="true"]').each((_, node) => {
    const el = $(node);
    if (el.parents('header, svg, [aria-hidden="true"]').length) return;
    const chars = el.text().replace(/\s+/g, ' ').trim().length;
    // A short negation or exception can reverse a clause. Length is not a safe
    // completeness waiver inside the document; exact UI exclusions remain reviewed.
    if (chars >= 100 || (chars > 0 && el.parents(scope).length)) issues.push({ reason: 'hidden_document_content_unresolved', target: el.attr('id') || null, chars });
  });
  const documentTitles = new Set<unknown>();
  let retainedDocumentHeaders = 0;
  const authoredVersion = /^v\d+(?:\.\d+){1,3}$/i;
  const authoredDate = /^(?:published on|last updated|updated|effective(?: date)?)[:\s]+(?:\d{4}-\d{2}-\d{2}|(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4})\.?$/i;
  $('header').each((_, header) => {
    const el = $(header);
    if (el.parents(scope).length && !el.find('h1,h2,h3,h4,h5,h6').length) {
      const remainder = el.clone();
      if (!el.closest(`${chrome}, [aria-hidden="true"]`).length) {
        const markers = remainder.find('p, small').filter((_, node) => {
          const field = $(node);
          if ((field.is('small') && field.parents('p').length)
              || field.closest('[aria-hidden="true"], a, button, [role="button"]').length
              || field.find('[aria-hidden="true"], a, button, [role="button"]').length) return false;
          const value = field.text().replace(/\s+/g, ' ').trim();
          return authoredVersion.test(value) || authoredDate.test(value);
        });
        if (markers.length) {
          // Preserve authored metadata verbatim in document order. Other
          // header text keeps the same review hold as before.
          el.empty();
          markers.each((_, node) => { el.append($('<p></p>').text($(node).text().replace(/\s+/g, ' ').trim())); });
          markers.remove();
          header.name = 'div'; retainedDocumentHeaders++;
        }
      }
      const chars = remainder.text().replace(/\s+/g, ' ').trim().length;
      if (chars) issues.push({ reason: 'removed_document_content_unreviewed', target: el.attr('id') || 'header', chars });
      return;
    }
    if (el.is('[role="banner"]') || el.parents(chrome).length || !el.parents(`${scope}, section`).length
        || !el.find('h1, h2, h3, h4, h5, h6').length) return;
    el.find('h1').each((_, h) => { documentTitles.add(h); });
    const external = !el.parents(scope).length;
    if (external && el.find('h1').length !== 1) issues.push({ reason: 'document_header_title_ambiguous', target: el.attr('id') || null, chars: el.text().trim().length });
    const extra = el.clone();
    const lists = el.find('dl').toArray();
    extra.find('dl').filter(index => approvedMetadata.has(lists[index])).remove();
    extra.find(external ? 'h1,nav' : 'h1,h2,h3,h4,h5,h6,nav').remove();
    const chars = approvedMetadata.has(header) ? 0 : extra.text().replace(/\s+/g, ' ').trim().length;
    if (chars) issues.push({ reason: 'document_header_metadata_unreviewed', target: el.attr('id') || null, chars });
    // Keep attributes: fragment IDs and existing boilerplate classes are evidence.
    header.name = 'div'; retainedDocumentHeaders++;
  });
  // Some publishers put a single document h1 in a section preceding <main>.
  // Recover only that actual semantic heading, never infer a title from keywords.
  const titles = $('h1').filter((_, heading) => !$(heading).parents(`${chrome}, header, [aria-hidden="true"]`).length
      && ($(heading).parents(scope).length > 0 || documentTitles.has(heading)))
    .map((_, heading) => $(heading).text().replace(/\s+/g, ' ').trim()).get().filter(Boolean);
  // Preserve loose inline runs as complete paragraphs, in DOM order. Selecting
  // only existing p/li elements loses real clauses in div/span and legal dates.
  // Wrapping every text node separately would break qualifiers and duplicate text.
  const semantic = 'h1,h2,h3,h4,h5,h6,p,li,table,dt,dd,blockquote';
  const boundaries = `${semantic},div,section,article,main,details,summary,pre,figure,figcaption,dl,ul,ol,[role="main"]`;
  const excluded = `${chrome},header,script,style,iframe,noscript,svg,form,[aria-hidden="true"]`;
  let retainedUnstructuredRuns = 0;
  function preserveRuns(node: AnyNode) {
    if (!('children' in node)) return;
    const el = $(node);
    if (el.is(excluded)) return;
    if (el.is('table')) {
      el.children('caption').each((_, caption) => {
        const text = $(caption).text().replace(/\s+/g, ' ').trim();
        if (text) { el.before($('<p></p>').text(text)); retainedUnstructuredRuns++; }
      });
      return;
    }
    if (el.is(semantic)) {
      if (el.is('li,blockquote,dt,dd')) {
        // Keep the parent's inline lead/continuations for the ordered serializer;
        // only promote separate leaf layout blocks, not a wrapper around a list.
        function preserveNestedLayout(parent: AnyNode) {
          if (!('children' in parent)) return;
          for (const child of [...parent.children]) {
            if (child.type === 'text' || child.type === 'comment' || $(child).is(excluded)) continue;
            if ($(child).is(semantic) || ($(child).is(boundaries) && !$(child).find(boundaries).length)) preserveRuns(child);
            else preserveNestedLayout(child);
          }
        }
        preserveNestedLayout(node);
      } else el.find('table').each((_, table) => { preserveRuns(table); });
      return;
    }
    let run: AnyNode[] = [];
    function flush() {
      if (run.length && $(run).text().trim()) {
        $(run).wrapAll('<p></p>'); retainedUnstructuredRuns++;
      }
      run = [];
    }
    for (const child of [...node.children]) {
      if (child.type === 'comment') continue;
      if (child.type !== 'text' && $(child).is(excluded)) { flush(); continue; }
      if (child.type !== 'text' && ($(child).is(boundaries) || $(child).find(boundaries).length)) {
        flush(); preserveRuns(child);
      } else run.push(child);
    }
    flush();
  }
  const roots = $(scope).filter((_, node) => !$(node).parents(scope).length);
  if (!roots.length) {
    issues.push({ reason: 'document_scope_unverified', target: null, chars: 0 });
    // Preserve unstructured body evidence for review. The missing-scope hold
    // remains mandatory even when a contract otherwise matches this content.
    preserveRuns($('body')[0]);
  }
  else if (roots.length > 1) issues.push({ reason: 'document_scope_ambiguous', target: null, chars: 0 });
  roots.each((_, node) => { preserveRuns(node); });
  return { html: $.html(), titles: [...new Set(titles)], retainedDisclosureIds, retainedDocumentHeaders, retainedUnstructuredRuns, issues, appliedExclusions };
}
export function extractEngineBody(html: string, sourceUrl: string, contentLanguage?: string, contract?: SourceContract | null): CaptureBody {
  if (Buffer.byteLength(html) > 5_000_000) throw new Error('response_body_too_large');
  if (detectBlockPage(html) || detectSoft404(html)) throw new Error('source_block_or_soft_404');
  // Identity is established by the reviewed contract, not English keyword counts.
  let extractionHtml = html;
  let reviewedDocumentScopeHash: string | undefined;
  let boundaryIssue: string | undefined;
  if (contract?.reviewedDocumentScope) {
    const original = load(html);
    const current = matchReviewedDocumentScope(original, contract.reviewedDocumentScope);
    if ('node' in current) {
      const scoped = original(current.node);
      extractionHtml = scoped.is('section,[role="article"]:not(article)') ? `<main>${original.html(scoped)}</main>` : original.html(scoped);
      reviewedDocumentScopeHash = digest(JSON.stringify(contract.reviewedDocumentScope));
    } else boundaryIssue = current.reason;
  }
  const prepared = prepareEngineHtml(extractionHtml, contract);
  const $source = load(html);
  const pdfPages: PdfPageEvidence[] = [];
  for (const { page, backend, text, textSha256, normalizedTextSha256, widgetCount, issues } of readPdfPages($source)) {
    pdfPages.push({ page, backend, textSha256, normalizedTextSha256, chars: text.length, widgetCount });
    for (const reason of issues) {
      if (['pdf_unreadable_glyph', 'pdf_page_text_missing', 'pdf_widget_reading_order_unreviewed',
        'pdf_alternate_reading_order_unreviewed', 'pdf_line_order_unreviewed'].includes(reason)) {
        prepared.issues.push({ reason, target: String(page), chars: text.length });
      }
    }
  }
  if (boundaryIssue) prepared.issues.push({ reason: boundaryIssue, target: contract!.reviewedDocumentScope!.selector, chars: 0 });
  let text = extractPolicyText(prepared.html, sourceUrl, { minimumTextLength: 100, preserveNestedBlockOrder: true });
  const scoped = Boolean(new URL(sourceUrl).hash);
  const restoredTitleFromDom = !scoped && text.length >= 100 && prepared.titles.length === 1
    && !text.split(/\r?\n/).some(line => line.replace(/^#{1,6}\s+/, '').trim() === prepared.titles[0]);
  if (restoredTitleFromDom) text = `# ${prepared.titles[0]}\n\n${text}`;
  if (text.length < 100) throw new Error(policyFragmentFailure(prepared.html, sourceUrl) ?? 'extraction_size_out_of_bounds');
  if (text.length > 500_000) throw new Error('extraction_size_out_of_bounds');
  const language = $source('html').attr('lang') || contentLanguage;
  return { html, captureId: randomUUID(), document: structureDocument(text), ...(language ? { language } : {}), ...(pdfPages.length ? { pdfPages } : {}),
    extraction: { retainedDisclosureIds: prepared.retainedDisclosureIds, retainedDocumentHeaders: prepared.retainedDocumentHeaders, retainedUnstructuredRuns: prepared.retainedUnstructuredRuns, restoredTitleFromDom, issues: prepared.issues, appliedExclusions: prepared.appliedExclusions,
      reviewedDocumentScopeHash, reviewedExclusionHash: digest(JSON.stringify(contract?.reviewedExclusions || [])),
      ...(contract?.reviewedHeaderMetadata ? { reviewedHeaderMetadataHash: digest(JSON.stringify(contract.reviewedHeaderMetadata)) } : {}) } };
}
/** Extraction uncertainty is a hard evidence gate, including cached/replayed bodies. */
export function assessCapture(body: CaptureBody, contract: SourceContract | null, sourceUrl: string) {
  const pdf = isPdfSource(sourceUrl) || body.pdfPages || body.pdfLinks
    ? { capture: body.pdfLinks, bytesSha256: body.entity?.sha256 } : undefined;
  const assessment = assessDocument(body.document, contract, sourceUrl, body.language, { captureId: body.captureId, pdf,
    attachmentLinks: expectedAttachmentLinks(body.html, sourceUrl, contract, body.linkBaseUrl), attachments: body.attachments });
  const exclusionsChanged = contract?.reviewedExclusions?.length && body.extraction?.reviewedExclusionHash !== digest(JSON.stringify(contract.reviewedExclusions));
  const scopeHash = contract?.reviewedDocumentScope ? digest(JSON.stringify(contract.reviewedDocumentScope)) : undefined;
  const scopeChanged = body.extraction?.reviewedDocumentScopeHash !== scopeHash;
  const metadataHash = contract?.reviewedHeaderMetadata ? digest(JSON.stringify(contract.reviewedHeaderMetadata)) : undefined;
  const metadataChanged = body.extraction?.reviewedHeaderMetadataHash !== metadataHash;
  const reasons = [...new Set([...assessment.reasons, ...(scopeChanged ? ['reviewed_document_scope_context_mismatch'] : []),
    ...(metadataChanged ? ['reviewed_header_metadata_context_mismatch'] : []),
    ...(exclusionsChanged ? ['reviewed_exclusion_context_mismatch'] : []), ...(body.extraction?.issues || []).map(issue => issue.reason), ...(body.attachmentErrors || []).map(error => error.reason)])];
  return { ...assessment, reasons, eligible: reasons.length === 0,
    completeness: body.extraction?.issues?.length ? 'unknown' : assessment.completeness };
}
export function cacheable(result: TransportResult, sourceUrl: string): boolean {
  const v = result.validators;
  // Conservative: no redirects and no Vary. Representation has a fixed client profile.
  return result.status === 200 && result.finalUrl === sourceUrl && Boolean(v?.etag || v?.lastModified)
    && !v?.vary && !/no-store|private/i.test(v?.cacheControl || '');
}

export async function acquire(input: TaskInput, transport: Transport = acquireEngineTransport, attachmentTransport: typeof acquireEngineAttachment = acquireEngineAttachment): Promise<Observation> {
  let observedAt = new Date().toISOString();
  if (!input.contract || input.contract.sourceUrl !== input.sourceUrl) return { artifactId: null, observedAt, source: 'none', httpStatus: 0, finalUrl: input.sourceUrl,
    notModified: false, eligible: false, reasons: [input.contract ? 'source_contract_mismatch' : 'source_contract_missing'], diagnostics: [] };
  const requirePdf = isPdfSource(input.sourceUrl);
  // Older PDF cache entries cannot establish that the original response was PDF.
  const clientProfile = requirePdf ? 'engine-pdf-http-client-2' : 'engine-http-client-1';
  const key = digest(JSON.stringify([input.sourceUrl, input.profileHash, input.contractHash, clientProfile]));
  const cached = !input.forceFresh ? await db.engineHttpCache.findUnique({ where: { key } }) : null;
  let cachedBody: CaptureBody | null = null;
  if (!input.contract.completenessInventory?.attachments?.length && cached && cached.profileHash === input.profileHash && cached.expiresAt > new Date()) {
    try {
      cachedBody = await readArtifact<CaptureBody>(cached.artifactId);
      if (cachedBody.document.hash !== input.baselineHash
        || ((requirePdf || cachedBody.pdfPages) && !cachedBody.pdfLinks)) cachedBody = null;
    } catch { /* Corrupt cache forces a full retrieval. */ }
  }
  const diagnostics: Observation['diagnostics'] = [];
  const attachmentRequests = new Map<string, ReturnType<typeof acquireEngineAttachment>>();
  const order: Array<'direct' | 'http2' | 'rendered'> = requirePdf ? ['direct', 'http2']
    : input.contract.preferredTransport === 'rendered' ? ['rendered', 'direct', 'http2'] : ['direct', 'http2', 'rendered'];
  const evidenceHolds = new Set<string>();
  let lastStatus = 0, finalUrl = input.sourceUrl;
  let lastCandidate: Observation | null = null;
  for (const source of order) {
    let result: TransportResult;
    try { result = await transport(input.sourceUrl, source, source === 'direct' && cachedBody && cached
      ? { etag: cached.etag || undefined, lastModified: cached.lastModified || undefined } : undefined); }
    catch (error) {
      diagnostics.push(error instanceof TransportIntegrityError
        ? { source, status: error.httpStatus, reason: 'transport_integrity_failed', transportProof: error.transportProof }
        : { source, status: 0, reason: 'transport_failed' });
      continue;
    }
    // Confirmation spacing is measured between received representations, not
    // request starts. Each fallback response gets its own receipt timestamp.
    observedAt = new Date().toISOString();
    lastStatus = result.status; finalUrl = result.finalUrl;
    if (result.status === 429 || result.status === 503) {
      return { artifactId: null, observedAt, source, httpStatus: result.status, finalUrl, notModified: false,
        eligible: false, reasons: ['origin_backoff'], retryAfterMs: result.retryAfterMs || 60_000,
        diagnostics: [...diagnostics, { source, status: result.status, reason: 'origin_backoff' }] };
    }
    if (hasLiveHostDrift(input.sourceUrl, finalUrl, source) || hasLivePathDrift(input.sourceUrl, finalUrl, source)) {
      diagnostics.push({ source, status: result.status, reason: 'source_drift' }); continue;
    }
    if (result.status === 304) {
      if (input.forceFresh || source !== 'direct' || !cached || !cachedBody || finalUrl !== input.sourceUrl
        || result.validators?.vary || /no-store|private/i.test(result.validators?.cacheControl || '')) {
        diagnostics.push({ source, status: 304, reason: 'conditional_cache_ineligible' }); continue;
      }
      const assessment = assessCapture(cachedBody, input.contract, input.sourceUrl);
      return { artifactId: cached.artifactId, observedAt, source, httpStatus: 304, finalUrl, notModified: true,
        coverage: assessment.coverage, transportProof: result.transportProof,
        eligible: assessment.eligible, reasons: assessment.reasons, cache: { key, etag: cached.etag, lastModified: cached.lastModified, profileHash: input.profileHash },
        diagnostics: [...diagnostics, { source, status: 304, reason: 'cached_representation_revalidated' }] };
    }
    if (!result.ok) {
      const reason = requirePdf && result.error === PDF_FORMAT_MISMATCH ? PDF_FORMAT_MISMATCH : 'transport_rejected';
      if (reason === PDF_FORMAT_MISMATCH) evidenceHolds.add(reason);
      diagnostics.push({ source, status: result.status, reason, transportProof: result.transportProof });
      continue;
    }
    let body: CaptureBody;
    try { body = extractEngineBody(result.html, input.sourceUrl, result.validators?.contentLanguage, input.contract); }
    catch (error) {
      const message = error instanceof Error ? error.message : '';
      const reason = message === 'scope_missing' || message === 'scope_incomplete' ? message : 'extraction_rejected';
      if (reason !== 'extraction_rejected') evidenceHolds.add(reason);
      diagnostics.push({ source, status: result.status, reason, transportProof: result.transportProof });
      continue;
    }
    if (result.transportProof) body.transportProof = result.transportProof;
    body.linkBaseUrl = finalUrl;
    // Page claims in source HTML become retained PDF evidence only when the
    // underlying HTTP entity actually starts with a PDF signature.
    if (result.entityBytes?.subarray(0, 5).toString('ascii') === '%PDF-') {
      body.pdfLinks = await readPdfExternalLinks(result.entityBytes).catch(() => undefined);
      if (!body.pdfLinks) body.extraction?.issues?.push({ reason: 'pdf_link_evidence_unavailable', target: null, chars: 0 });
    } else delete body.pdfPages;
    if (result.entityBytes?.length) {
      body.entity = { artifactId: await putArtifact(result.entityBytes.toString('base64')),
        sha256: createHash('sha256').update(result.entityBytes).digest('hex') };
    }
    await captureExpectedAttachments(body, input, attachmentTransport, attachmentRequests);
    const artifactId = await putArtifact(body);
    const assessment = assessCapture(body, input.contract, input.sourceUrl);
    diagnostics.push({ source, status: result.status, reason: assessment.eligible
      ? assessment.coverage.state === 'matched_reviewed_reference' ? 'reviewed_reference_matched' : 'legacy_contract_only_coverage_unknown'
      : assessment.reasons.join(',') });
    // A successful HTTP response with incomplete identity/coverage triggers the next transport.
    if (!assessment.eligible && source !== order[order.length - 1]) {
      lastCandidate = { artifactId, observedAt, source, httpStatus: result.status, finalUrl, notModified: false,
        coverage: assessment.coverage, transportProof: result.transportProof,
        eligible: false, reasons: assessment.reasons, diagnostics };
      continue;
    }
    const cache = assessment.eligible && source === 'direct' && cacheable(result, input.sourceUrl)
      ? { key, etag: result.validators?.etag || null, lastModified: result.validators?.lastModified || null, profileHash: input.profileHash } : undefined;
    return { artifactId, observedAt, source, httpStatus: result.status, finalUrl, notModified: false,
      coverage: assessment.coverage, transportProof: result.transportProof,
      eligible: assessment.eligible, reasons: assessment.reasons, diagnostics, cache };
  }
  if (lastCandidate) return { ...lastCandidate, diagnostics };
  return { artifactId: null, observedAt: new Date().toISOString(), source: 'none', httpStatus: lastStatus, finalUrl, notModified: false,
    eligible: false, reasons: evidenceHolds.size ? [...evidenceHolds] : ['live_source_unverified'], diagnostics };
}

/** Only exact reviewed attachment URLs are requested; no recursive crawler. */
export function expectedAttachmentLinks(html: string, sourceUrl: string, contract: SourceContract | null,
  linkBaseUrl = sourceUrl): Record<string, number> {
  const counts: Record<string, number> = Object.create(null);
  if (contract?.completenessInventory?.schemaVersion !== 2) return counts;
  const $ = load(html);
  let roots = $('main, article, [role="main"]');
  if (contract.reviewedDocumentScope) {
    const current = matchReviewedDocumentScope($, contract.reviewedDocumentScope);
    if (!('node' in current)) return { unresolved_reviewed_document_scope: 1 };
    roots = $(current.node);
  }

  try {
    const fragment = decodeURIComponent(new URL(sourceUrl).hash.slice(1));
    if (fragment) {
      roots = $('[id]').filter((_, node) => $(node).attr('id') === fragment);
      if (roots.length !== 1) { counts.unresolved_fragment_scope = 1; return counts; }
    }
  } catch { counts.unresolved_fragment_scope = 1; return counts; }
  const anchors = roots.length ? roots.find('a[href]').add(roots.filter('a[href]')) : $('a[href]');
  const seen = new Set<AnyNode>();
  const reviewedAliases = new Map(contract.reviewedSelfLinkAliases?.map(alias => [alias.sourceHref, alias.inventoryHref]));
  anchors.each((_, node) => {
    if (seen.has(node)) return; seen.add(node);
    try {
      const parsed = new URL($(node).attr('href')!, linkBaseUrl);
      if (!['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol)) return;
      const url = reviewedAliases.get(parsed.href) ?? parsed.href;
      counts[url] = (counts[url] || 0) + 1;
    } catch { /* malformed link cannot satisfy coverage */ }
  });
  return counts;
}
async function captureExpectedAttachments(body: CaptureBody, input: TaskInput, transport: typeof acquireEngineAttachment,
  requests: Map<string, ReturnType<typeof acquireEngineAttachment>>) {
  const expected = input.contract?.completenessInventory;
  if (expected?.schemaVersion !== 2 || !expected.attachments?.length) return;
  body.attachments = []; body.attachmentErrors = [];
  const links = expectedAttachmentLinks(body.html, input.sourceUrl, input.contract, body.linkBaseUrl);
  let totalBytes = 0, totalText = 0;
  for (const attachment of expected.attachments) {
    const endpoint = attachment.reviewedFetchUrl ?? attachment.url;
    if (!attachment.reviewedFetchUrl && new URL(endpoint).origin !== new URL(input.sourceUrl).origin) {
      body.attachmentErrors.push({ url: attachment.url, reason: 'attachment_cross_origin_requires_dedicated_acquisition' }); continue;
    }
    if (links[attachment.url] !== attachment.linkOccurrences) {
      body.attachmentErrors.push({ url: attachment.url, reason: 'attachment_link_occurrences_mismatch' }); continue;
    }
    try {
      // Reusing an in-run promise prevents fallback retries from issuing more requests.
      if (!requests.has(endpoint)) requests.set(endpoint, transport(endpoint));
      const result = await requests.get(endpoint)!;
      if (result.status !== 200 || result.finalUrl !== endpoint || result.mediaType !== attachment.mediaType) throw new Error('attachment_identity_or_type_mismatch');
      totalBytes += result.bytes.length;
      if (result.bytes.length > 1_000_000 || totalBytes > 2_000_000) throw new Error('attachment_capture_budget_exceeded');
      const reviewedLanguage = attachment.mediaType === 'application/pdf'
        && createHash('sha256').update(result.bytes).digest('hex') === attachment.bytesSha256
        ? attachment.coverage.scope.language : undefined;
      const captured = extractEngineBody(result.html, attachment.url, result.language || reviewedLanguage);
      const expectedStructure = attachment.reviewedPdfStructure;
      let reviewedPages: PdfPageInput[] | null = null;
      if (expectedStructure && reviewedLanguage) {
        const initialPages = readPdfPages(load(result.html));
        const positioned = expectedStructure.pages.filter(page => page.positioned).map(page => page.page);
        reviewedPages = positioned.length
          ? applyReviewedPdfPositions(expectedStructure, attachment.coverage.units, initialPages,
            await readPositionedPdfPages(result.bytes, positioned).catch(() => new Map()))
          : initialPages;
      }
      const projected = expectedStructure && reviewedPages
        ? projectReviewedPdfStructure(expectedStructure, attachment.coverage.units, reviewedPages, result.bytes, attachment.bytesSha256)
        : null;
      const document = projected ? structureDocument(projected) : captured.document;
      const issues = (captured.extraction?.issues || []).filter(issue => !projected
        || (issue.reason !== 'pdf_alternate_reading_order_unreviewed'
          && !(reviewedPages?.[Number(issue.target) - 1]?.geometrySha256
            && ['pdf_widget_reading_order_unreviewed', 'pdf_line_order_unreviewed'].includes(issue.reason))))
        .map(issue => issue.reason);
      if (expectedStructure && !projected) issues.push('pdf_reviewed_projection_mismatch');
      totalText += document.text.length;
      if (totalText > 1_000_000) throw new Error('attachment_capture_budget_exceeded');
      const pdfPages = projected && reviewedPages && reviewedPages.some(page => page.geometrySha256)
        ? reviewedPages.map(({ page, backend, text, textSha256, normalizedTextSha256, widgetCount, geometrySha256, originalTextSha256 }) =>
          ({ page, backend, chars: text.length, textSha256, normalizedTextSha256, widgetCount,
            ...(geometrySha256 && originalTextSha256 ? { geometrySha256, originalTextSha256 } : {}) }))
        : captured.pdfPages;
      const pdfLinks = attachment.mediaType === 'application/pdf'
        ? await readPdfExternalLinks(result.bytes).catch(() => undefined) : undefined;
      body.attachments.push({ url: attachment.url, finalUrl: result.finalUrl, status: result.status,
        mediaType: result.mediaType, bytesBase64: result.bytes.toString('base64'), extractionIssues: issues, document,
        language: captured.language, transportProof: result.transportProof, ...(pdfLinks ? { pdfLinks } : {}), ...(pdfPages && result.bytes.subarray(0, 5).toString('ascii') === '%PDF-' ? { pdfPages } : {}) });
    } catch (error) {
      const token = error instanceof Error && ['attachment_capture_budget_exceeded', 'attachment_identity_or_type_mismatch',
        'attachment_redirect_unreviewed', 'attachment_response_not_complete'].includes(error.message)
        ? error.message : 'attachment_capture_failed';
      body.attachmentErrors.push({ url: attachment.url, reason: token });
    }
  }
}
