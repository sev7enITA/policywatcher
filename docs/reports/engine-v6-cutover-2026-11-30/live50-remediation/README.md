# Engine 6 remediation after the 50-policy staging canary

30 November 2026. The follow-up begins with the [previous staging receipt](../live50-bytes/staging-receipt-reviewed-links.json). Its 46 review cases had intact HTTP response bytes. The remaining work concerned the independent references, extraction and linked annexes.

## Decisions on the 46 review cases

The [case ledger](review46-adjudication.json) covers all 46 policy IDs, including the original live reasons and frozen-source observations. Independent review prepared twelve eligible offline corrections and two further parent-only corrections. Those twelve include exact hash-bound UI exclusions for seven documents, revised table scope for Cloudflare, nested-list repairs for two Waze documents and Wise, and authored version and publication-date retention for Klarna SMS. The source references were reconstructed from the archived independent HTML. For AWS Service Terms and OpenAI Services Agreement, the parent text and links matched offline after repairing missing layout runs and nested-list leads. Their linked PDFs still require the separate text check.

Negative tests cover altered UI hashes, removed legal clauses and rows, and removed policy version metadata. [Klarna SMS date and scope check](klarna-sms-offline.json)

## Reviewed PDF endpoints

The contract now supports a separately reviewed HTTPS fetch endpoint for an explicitly linked PDF. The linked URL and occurrence count remain the scope of the assertion. The approved fetch URL must match the independently retained reference URL and its expected digest. Direct requests keep the existing pinned-address, TLS and no-redirect behavior. The coverage check compares the fetch endpoint, MIME type, PDF signature, SHA-256 and extracted text. The contract rejects multiple link identities sharing the same effective endpoint.

From staging, AWS, OpenAI, Atlassian and Salesforce returned the four previously missing PDFs with matching bytes. Salesforce was fetched from the final publisher URL approved in the contract. A separate local comparison on the same archived files found normalized text differences on all five annexes. For OpenAI the two engines produced the same bag of words, with differences in sequence. Other files also differed in token counts. These diagnostics identify text-order and segmentation questions for adjudication. They do not identify either parser as ground truth. [Offline PDF comparison](pdf-text-contrast.jsonl)

## Preserved diagnostic run

Run `22baa9df-55ea-4bfa-a166-ed90c29260e1` recorded 50/50 fresh verified parent entities, 5/5 expected PDF byte digests, 15 parent inventories pending confirmation and 35 in review. Its executable manifest was internally consistent, but the extraction profile had not been regenerated for the last code changes. It is retained as diagnostic evidence. The final run uses a different implementation identity and a fresh isolated SQLite database. [Diagnostic receipt](staging-diagnostic.json)

## Verified repeat on the rebuilt extraction profile

Run `991c677c-b267-41be-af23-5a5abd29141f` used commit `98cd7a8e85c5f9b2e6fe67b9d844012cbfffc738`, implementation SHA-256 `2734fa325d35288a9422343291082e949d7b69c7fd979ff14d2fa12e96b71d3d` and contract SHA-256 `c2fb16ff52c6ea2937bb46bcee9b54714a29b29101fcf6198844b65de965e4a8`. A concurrent startup hit Prisma `P1008` after 50 tasks were queued and before acquisition. The same durable run resumed with one worker and bounded CPU affinity. The 190.417-second elapsed time includes this recovery and the queue wait.

| Measure | Result |
| --- | --- |
| Parent acquisition | 50 HTTP 200 and 50/50 independently verified stored HTTP entity SHA-256 values. Nineteen direct responses and 31 HTTP/2 responses. |
| Parent inventories | The original four plus 12 of the prior 46 advanced to `confirmation_pending`. Thirty-four remained in review. |
| Review reasons | 32 order mismatches, 30 cases with unexpected units and 23 with missing reference units. These overlap. Source-boundary and unresolved UI controls also remained visible. |
| Annex acquisition | 5/5 fetched with the expected byte digest. No attachment acquisition errors. |
| Annex text | All five recorded `attachment_extraction_coverage_mismatch`. PDF text verification remains open. No annex-bearing policy was cleared by its byte match. |
| Side effects | Zero public changes, snapshots, AI invocations and outbox entries. SQLite quick and foreign-key checks passed. |

The final local regression suite passed 1,884 tests with 14 skipped. Extraction and implementation profile checks passed with the exact source copied to staging. Production promotion and the conditional public video remain on **HOLD**. [Verified per-policy receipt](staging-receipt.json)

## Four confirmations on the original candidate

Staging left the four first observations on their original code, contracts and database. At 06:17:45 UTC, after the latest saved eligibility time, the worker selected those four policy IDs on a separate observe/silent run `03af856d-4d6d-4172-97d5-8a000f34184f`. AWS Site Terms, AWS Acceptable Use Policy, Apple Website Terms of Use and Coca-Cola US Terms of Service each reached `observed_baseline_ready`. The fresh HTTP 200 captures arrived 3,604–3,650 seconds after the matching first observations. An independent database read rehashed each before and after entity, matched the structured document and transport context, and verified distinct capture artifacts. The read-only verifier's first invocation failed on Python 3.9's parsing of the UTC `Z` suffix. The verifier was corrected and rerun on the same stored observations. Zero public changes, model calls, snapshots and notification entries. [Four-confirmation receipt](four-confirmations.json)

## Live repeat after the four confirmations

Run `781b31b3-399a-4619-9dd8-a869590b1fca` used the rebuilt candidate and the same 50 revised contracts on another empty isolated database. The isolated worker completed the run in 127.641 seconds. Fetch task p95 including queue wait was 122.624 seconds. All 50 HTTP entities and all five PDFs passed the independent byte verification. All 50 policy outcomes matched the preceding run of this candidate. Sixteen qualified for the next confirmation gate and 34 stayed in review. The five PDF extractions still failed the independent inventory check. There were zero public changes, snapshots, model calls and outbox entries. These first observations belong to the updated implementation. The original four confirmations are recorded separately under their own implementation digest. [Post-confirmation staging receipt](staging-post-confirmation.json)

The video and production promotion remain on **HOLD**.
