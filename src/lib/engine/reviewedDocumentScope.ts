import type { CheerioAPI } from 'cheerio';
import { isTag, type AnyNode, type Element } from 'domhandler';
import { digest, type ReviewedDocumentScope } from './document';

const semanticRoots = 'main,article,[role="main"],[role="article"]';
const unsuitableRoot = 'nav,footer,aside,[role="banner"],[role="contentinfo"],[role="dialog"],[hidden],[aria-hidden="true"],template,script,style';

export function matchReviewedDocumentScope($: CheerioAPI, scope: ReviewedDocumentScope):
  { node: Element } | { reason: string } {
  try {
    const selected = $(scope.selector);
    if (selected.length !== 1 || selected.closest(unsuitableRoot).length > 0
      || (!selected.is(semanticRoots) && !(selected.is('section') && selected.parents(semanticRoots).length))) {
      return { reason: 'reviewed_document_root_changed' };
    }
    const node = selected[0];
    if (!isTag(node)) return { reason: 'reviewed_document_root_changed' };
    const excluded = new Set<AnyNode>();
    for (const rule of scope.outsideUi) {
      const choice = $(rule.selector);
      if (choice.length !== 1 || choice.is('html,body') || choice[0] === node
        || selected.parents().toArray().some(parent => parent === choice[0]) || choice.parents().toArray().some(parent => parent === node)
        || excluded.has(choice[0]) || digest($.html(choice)) !== rule.htmlSha256) {
        return { reason: 'reviewed_document_boundary_changed' };
      }
      // Do not authorize discarding a competing visible legal document by selector.
      const disjointRoots = choice.find(semanticRoots).add(choice.filter(semanticRoots));
      if (disjointRoots.toArray().some(root => !$(root).closest('header,nav,[role="banner"],[aria-hidden="true"]').length)) {
        return { reason: 'reviewed_document_boundary_changed' };
      }
      excluded.add(choice[0]);
    }
    const pending: AnyNode[] = $(semanticRoots).filter((_, el) => !$(el).parents(semanticRoots).length && !$(el).parents().toArray().some(parent => excluded.has(parent))).toArray();
    while (pending.length) {
      const next = pending.pop()!;
      if (next === node || excluded.has(next)) continue;
      if (next.type === 'text' && next.data.trim()) return { reason: 'reviewed_document_boundary_unaccounted' };
      if (!('children' in next)) continue;
      const el = $(next);
      if (el.is('script,style')) continue;
      if (el.is('a[href],img,iframe,[aria-label]')) return { reason: 'reviewed_document_boundary_unaccounted' };
      for (const child of next.children) pending.push(child);
    }
    return { node };
  } catch {
    return { reason: 'reviewed_document_boundary_changed' };
  }
}
