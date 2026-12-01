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

## Staging build

The first packaging attempt failed because the bundler tried to include the WASM runtime as a WASI import. Loading the binary from the pinned package cleared that error. The default build then reached the host's process limit while spawning page workers. With two workers, the final isolated Next.js build on the staging host compiled, type-checked and generated 198/198 static pages. The packaged WASM SHA-256 `5e4cd023c3dad4a895b3571ca573d3fc51bac6de48360d95283134385b954eaa` matched the installed copy. Both Node entry points initialized PDFium from the standalone filesystem. Build source `1d21ab982a9d2f4c9874364a899db60935460301`.

## Sixteen confirmations on the original candidate

On 30 November between 07:48:25 and 07:48:46 Europe/Rome, a dedicated staging worker confirmed 16 of 16 pending private baseline candidates in their original isolated database. For every policy, the verifier re-hashed the retained entity bytes and extracted text in both HTTP 200 responses. Each pair used distinct artifacts, the same source, final URL, acquisition profile and source contract, and the same extracted-text digest. Real elapsed intervals ranged from 3,620.104 to 3,709.762 seconds. Raw entity hashes also matched for two policies. The other 14 retained different raw bytes with the same extracted text.

These observations belong to implementation `2734fa325d35288a9422343291082e949d7b69c7fd979ff14d2fa12e96b71d3d`. Run `47aee992-4adb-47ab-87f6-7293508953af` produced 16 private `observed_baseline_ready` outcomes, zero AI invocations, zero public changes or snapshots, and zero outbox entries. [Per-policy timestamps and digests](sixteen-confirmations.json)

## Live staging canary with the new extractor

On 30 November from 07:49:12 to 07:51:23 Europe/Rome, the new candidate processed the same 50 sources in a fresh isolated database. The worker ran in Preview observe/silent mode. The ordinary enqueue, fetch, extraction and verification path completed in 130.611 seconds. Fetch completion p95 from enqueue was 124.931 seconds for a single worker and includes queue time. All 50 fresh HTTP 200 entities and all five linked PDF digests passed an independent read of the retained database artifacts. SQLite integrity and foreign-key checks passed.

Twenty-one policy inventories matched and entered private confirmation. This includes 16 sources already confirmed on the previous implementation and five from the group of 34 in review. The new implementation has its own observation history. The five recovered policies are Zoom OnZoom and Zoom Events Privacy Statement, Zoom Contact Center Acceptable Use Policy, Zoom Terms of Service, Apple Intelligence & Privacy, and Waze Content Moderation Policy.

Twenty-nine of the original 34 remain in review, including the Zoom Privacy Statement. Its 159 ordered text units matched. Comparing the retained live links to the independent inventory isolated the difference to the absence of `cms_guid` on 13 distinct URLs with 34 total occurrences. Host, path, fragment and occurrence counts otherwise matched. Publisher destination equivalence remains unverified, so the link gate held. [Live 50-policy receipt](staging-receipt.json) · [Zoom link comparison](zoom-link-receipt.json)

All five annexes carry the expected SHA-256, with page evidence for 51/51 pages. All five still differ from the independent structural reference. AWS and OpenAI passed the ordered page-text comparison offline and need structural segmentation review. Klarna still needs the PDFium fallback order independently attested. Atlassian retains 26 widgets and needs a visible appearance and reading-order check. Salesforce needs its remaining seven layout-disagreement pages adjudicated. The staging run also emitted PDF.js font diagnostics. [Staging PDF page evidence](staging-pdf-pages.json)

The staging decision is **HOLD**. The successful queue completion and byte checks establish capture and processing for this canary. The unresolved coverage checks keep the release criteria open. The run produced zero public changes, snapshots, notifications or AI invocations. No production deployment or release video was initiated.
