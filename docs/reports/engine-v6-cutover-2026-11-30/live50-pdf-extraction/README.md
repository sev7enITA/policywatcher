# Engine 6 PDF extraction and the 34 review cases

30 November 2026. The follow-up uses the same 50 source URLs as the [previous staged run](../live50-remediation/staging-post-confirmation.json). The prior run recorded complete entity-byte checks for 50 parents and five linked PDFs. Sixteen parent inventories were pending confirmation.

## Source boundaries

Delegated review adjudicated all 34 held cases. Six corrected contracts passed frozen-source replay. They cover four Zoom documents, Waze Content Moderation and Apple Intelligence & Privacy. Zoom's document root is distinct from the navigation template's additional `main` elements. Waze's legal article excludes its adjacent survey and navigation. Apple's correction accounts for definition terms duplicated by layout wrappers. The other 28 cases retain the reasons in the case ledger.

A reviewed source contract can identify one document root and pin adjacent UI regions to exact HTML hashes. Both extraction and link inventory use that boundary. The reviewer checked that loss of a real clause, duplicate roots and changed UI still trigger a hold. The authenticated editor preserves reviewed boundaries on older client edits and supports their explicit removal. [Per-policy adjudication](review34-adjudication.json) · [Boundary test evidence](reviewed-root-proof.json)

## PDF evidence

Independent forensic review covered all 51 physical pages of the five archived PDFs. The new extractor retains page boundaries and hashes, separates visible margin metadata, recovers glyphs through a locally packaged PDFium fallback when PDF.js emits unreadable characters, and retains visible text widget values. The annotation and alternate-parser branches retain explicit review reasons when order or appearance still require adjudication. The WASM dependency is pinned and loaded from the installed package. [PDFium text API](https://www.embedpdf.com/docs/pdfium/functions/FPDFText_GetText)

| Linked PDF | Offline result on the archived bytes |
| --- | --- |
| AWS | Ordered normalized text matches Poppler layout on 10/10 pages. The earlier reference used Poppler's default ordering, which moved some numbered clauses. |
| Klarna | PDFium restored the six lost `fi` ligatures. The complete normalized page matches Poppler's two extraction modes. The embedded font and MuPDF supplied independent corroboration. |
| OpenAI | Footer text and page numbers are retained at the end of the physical page. The complete ordered normalized text matches both Poppler modes on 3/3 pages. |
| Atlassian | 26 visible widget values are retained in the page evidence. Their relationship to other text and to the visible signature-form appearance still requires adjudication. |
| Salesforce | The ordered normalized result matches Poppler layout on 10/17 pages. Form and remaining layout differences keep the stricter inventory open. |

The offline equality comparison uses whitespace, NFC and explicitly scoped presentation ligatures. It preserves text order across and within pages. These checks cover ordered page text. The independently authored structural inventory still has its own clause and ordering conditions. [Candidate page comparison](pdf-candidate-pages.jsonl) · [Independent PDF diagnostics](pdf-independent-diagnostics.json)

## Model cross-checks

Antigravity returned an advisory answer with **Orchestrator Gemini 4 Neon High** selected. It highlighted shared parser errors, mistaken fallback promotion, visible-field recall and misplaced footers. We retained strict hold behavior. Gemini's proposed fractional joined-word tolerance was not adopted as an eligibility rule.

LM Studio returned two visible advisory reviews, from **Qwen2.5 3B Instruct** and **Inkling 2 Mini Uncensored**. Inkling correctly framed the recovered glyphs and widget values as partial evidence. We rejected its proposed rule that a glyph omission must be absent across all readers. The exact same Klarna page provides a counterexample. We also rejected Qwen's suggestion to use the same renderer as its own independent oracle. The first local 27B request ended at its token cap with no visible answer. Model reviews did not execute or validate the staged worker, and did not authorize a release.

The five PDF replays were also run with operating-system network access denied. All five machine-readable results matched the ordinary offline comparison byte for byte. The local application suite passed 1,886 tests with 14 skipped. TypeScript contract and authentication checks ran on the same source.
