import { load } from 'cheerio';
import { describe, expect, it } from 'vitest';
import { assessCapture, extractEngineBody } from '../engine/acquisition';
import { coverageInventoryDigest, coverageScopeId, observedCoverageSequenceDigest, observedCoverageUnits, type ReviewedCoverageInventory } from '../engine/coverage';
import { digest, parseSourceContract, structureDocument } from '../engine/document';
import { reviewedFixture } from './fixtures/independentCoverage';

const sourceUrl = 'https://example.test/privacy';
const body = 'The publisher retains account records for thirty days under the stated conditions.';
const terminal = 'Contact the privacy team for more details about this policy.';
const reviewedLink = sourceUrl + '?edition=published#contact';
const selfLink = sourceUrl + '#contact';
const header = '<header id="reviewed"><h1>Privacy Policy</h1><p>Published on October 1, 2026</p><p>These terms apply to customers in the United States.</p></header>';
const footer = '<h2 id="contact">Contact</h2><p>' + terminal + '</p>';
const html = (head = header, href = selfLink) =>
  `<html lang="en"><article>${head}<h2>Data use</h2><p>${body}</p><p><a href="${href}">Contact details</a></p>${footer}</article></html>`;

function fixture() {
  const reference = structureDocument([
    '# Privacy Policy', 'Published on October 1, 2026', 'These terms apply to customers in the United States.',
    '## Data use', body, 'Contact details', '## Contact', terminal,
  ].join('\n\n'));
  const scope = { sourceUrl, language: 'en' as const, referenceVersion: 'publisher-reviewed-fixture' };
  const expected: Omit<ReviewedCoverageInventory, 'inventorySha256'> = {
    schemaVersion: 1, scope, scopeId: coverageScopeId(scope),
    reference: { method: 'manual_reference', url: sourceUrl, sha256: reference.hash,
      capturedAt: '2026-11-30T05:00:00.000Z', reviewedAt: '2026-11-30T05:06:00.000Z',
      reviewNote: 'Synthetic independently authored publisher edition.' },
    units: observedCoverageUnits(reference), sequenceSha256: observedCoverageSequenceDigest(reference),
    links: [{ url: reviewedLink, occurrences: 1, purpose: 'reference' }],
  };
  return parseSourceContract({
    schemaVersion: 1, sourceUrl, titleAliases: ['Privacy Policy'], requiredHeadings: ['Data use', 'Contact'],
    terminalText: terminal, language: 'en', minimumChars: 100, maximumChars: 500_000, preferredTransport: 'direct',
    reviewedAt: '2026-11-30T05:06:00.000Z', reviewNote: 'Synthetic reviewed authority and legal edition.',
    completenessInventory: reviewedFixture(expected),
    reviewedHeaderMetadata: { selector: 'header#reviewed', kind: 'authored_header', htmlSha256: digest(header),
      reviewNote: 'Visible publisher date and legal applicability were independently authored.' },
    reviewedSelfLinkAliases: [{ sourceHref: selfLink, inventoryHref: reviewedLink, evidenceSha256: digest('reviewed publisher trace') }],
  });
}

function check(payload: string, sourceContract = fixture()) {
  const capture = extractEngineBody(payload, sourceUrl, 'en', sourceContract);
  return { capture, ...assessCapture(capture, sourceContract, sourceUrl) };
}

describe('reviewed source evidence', () => {
  it('retains the complete authored header and holds on changed or unsafe header content', () => {
    const matched = check(html());
    expect(matched.eligible).toBe(true);
    expect(matched.capture.document.text).toContain('These terms apply to customers in the United States.');
    const hidden = header.replace('</header>', '<p aria-hidden="true">A distinct legal exception.</p></header>');
    const sourceContract = fixture();
    const parsed = load(hidden);
    const pin = sourceContract.reviewedHeaderMetadata;
    if (!pin || Array.isArray(pin)) throw new Error('Expected the legacy single header pin.');
    const invalidMetadata = { ...pin, htmlSha256: digest(parsed.html(parsed('header'))) };
    expect(check(html(hidden), { ...sourceContract, reviewedHeaderMetadata: invalidMetadata }).reasons).toContain('reviewed_header_metadata_invalid');
    expect(check(html(header.replace('October 1', 'October 2'))).reasons).toContain('reviewed_header_metadata_changed');
    expect(check(html(header.replace('<p>These terms apply to customers in the United States.</p>', ''))).reasons)
      .toContain('completeness_reference_units_missing');
  });

  it('pins multiple distinct heading-bearing headers and rejects semantic or interactive SVG even when re-pinned', () => {
    const current = fixture();
    const pin = current.reviewedHeaderMetadata;
    if (!pin || Array.isArray(pin)) throw new Error('Expected the legacy single header pin.');
    const selector = 'header#data-use';
    const dataHeader = (icon: string) => `<header id="data-use"><h2>Data use</h2><p>${body}${icon}</p></header>`;
    const document = (icon: string) => html().replace(`<h2>Data use</h2><p>${body}</p>`, dataHeader(icon));
    const contractFor = (icon: string) => {
      const $ = load(document(icon));
      return parseSourceContract({ ...current, reviewedHeaderMetadata: [pin, { ...pin, selector, htmlSha256: digest($.html($(selector))) }] });
    };
    const path = '<path d="M0 0L1 1"></path>';
    const safe = `<svg aria-hidden="true" width="18" viewBox="0 0 18 18">${path}</svg>`;
    const reviewed = contractFor(safe);
    const complete = check(document(safe), reviewed);
    expect(complete.eligible).toBe(true);
    expect(complete.capture.document.text).toContain(body);
    expect(check(document(safe).replace(body, 'Revised clause.'), reviewed).reasons).toContain('reviewed_header_metadata_changed');
    expect(check(document(safe).replace(dataHeader(safe), dataHeader(safe).repeat(2)), reviewed).reasons)
      .toContain('reviewed_header_metadata_changed');
    const duplicateTarget = { ...reviewed, reviewedHeaderMetadata: [pin, { ...pin, selector: '#reviewed' }] };
    expect(check(document(safe), parseSourceContract(duplicateTarget)).reasons).toContain('reviewed_header_metadata_changed');
    for (const unsafe of [
      `<svg aria-hidden="true"><title>Legal qualifier</title>${path}</svg>`,
      '<svg aria-hidden="true"><text>Legal qualifier</text></svg>',
      '<svg aria-hidden="true"><use href="#related"></use></svg>',
      `<svg aria-hidden="true" onload="missing">${path}</svg>`,
      '<svg aria-hidden="true"><path d="M0 0L1 1" onclick="missing"></path></svg>',
      `<svg>${path}</svg>`,
    ]) {
      expect(check(document(unsafe), contractFor(unsafe)).reasons).toContain('reviewed_header_metadata_invalid');
    }
    for (const pins of [[pin, pin], [], Array.from({ length: 25 }, (_, index) => ({ ...pin, selector: `#h-${index}` }))]) {
      expect(() => parseSourceContract({ ...current, reviewedHeaderMetadata: pins })).toThrow('invalid_reviewed_header_metadata');
    }
  });

  it('counts only the reviewed exact self-link and keeps unknown queries or fragments visible', () => {
    const sourceContract = fixture();
    for (const href of [selfLink, reviewedLink]) expect(check(html(header, href), sourceContract).eligible).toBe(true);
    for (const href of [sourceUrl + '?edition=other#contact', sourceUrl + '#another']) {
      expect(check(html(header, href), sourceContract).coverage.detail.linkState).toBe('mismatch');
    }
    const alias = sourceContract.reviewedSelfLinkAliases![0];
    for (const sourceHref of ['https://elsewhere.test/privacy#contact', sourceUrl + '#another', sourceUrl + '?all=true#contact']) {
      expect(() => parseSourceContract({ ...sourceContract, reviewedSelfLinkAliases: [{ ...alias, sourceHref }] }))
        .toThrow('invalid_reviewed_self_link_alias');
    }
  });

  it('allows an exact same-origin alias on the independently reviewed canonical path only', () => {
    const current = fixture();
    const { inventorySha256, ...base } = current.completenessInventory!;
    expect(inventorySha256).toMatch(/^[a-f0-9]{64}$/);
    const canonical = 'https://example.test/legal/privacy?edition=published';
    const target = canonical + '#contact';
    const link = 'https://example.test/legal/privacy#contact';
    const candidate = (referenceUrl: string, inventoryHref = target, sourceHref = link) => {
      const revised = { ...base, reference: { ...base.reference, url: referenceUrl },
        links: [{ url: inventoryHref, occurrences: 1, purpose: 'reference' as const }] };
      return parseSourceContract({ ...current, completenessInventory: { ...revised, inventorySha256: coverageInventoryDigest(revised) },
        reviewedSelfLinkAliases: [{ sourceHref, inventoryHref, evidenceSha256: digest('official canonical destination receipt') }] });
    };
    const reviewed = candidate(canonical);
    expect(check(html(header, target), reviewed).eligible).toBe(true);
    expect(check(html(header, link), reviewed).eligible).toBe(true);
    expect(check(html(header, canonical.replace('/legal/privacy', '/legal/cookies') + '#contact'), reviewed).eligible).toBe(false);
    for (const referenceUrl of [sourceUrl, canonical.replace('edition=published', 'edition=other'), canonical.replace('example.test', 'elsewhere.test')]) {
      expect(() => candidate(referenceUrl)).toThrow('invalid_reviewed_self_link_alias');
    }
    expect(() => candidate(canonical, target, 'https://example.test/elsewhere#contact')).toThrow('invalid_reviewed_self_link_alias');
  });
});
