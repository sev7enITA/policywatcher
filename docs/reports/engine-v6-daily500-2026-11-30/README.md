# Engine 6 daily capacity qualification

30 November 2026 · Private staging

**The 500-policy daily qualification remains open.** The frozen 500 retrieval scopes were exercised with the diagnostic transport and through a separate durable staging run. Complete transport, extracted text, reviewed document coverage and an independently confirmed baseline are different measurements.

| Measurement | Observed |
| --- | ---: |
| Configured scopes, distinct network endpoints, origins | 500 / 495 / 199 |
| Diagnostic transport attempts | 609 |
| Independently verified HTTP 200 entity receipts | 384 / 495 endpoints · 389 / 500 scopes |
| Extraction returned text | 362 / 500 scopes |
| Extraction returned text with structural review issues | 245 / 362 |
| Extraction returned text without reported structural issues | 117 / 362 |
| Diagnostic elapsed time | 648.686 s |
| Diagnostic p50 / p95 per transport attempt | 221 ms / 2,337 ms |
| Diagnostic peak resident memory | 860,444 KiB |
| Diagnostic retained files | 557,722,764 bytes of entities, derived bodies and extraction files |
| Managed worker scopes accounted for | 500 / 500 · 1,000 completed tasks |
| Managed worker contracts admitted from earlier review | 46 / 500 |
| Managed worker complete and rehashed HTTP 200 entities | 46 / 500 |
| Managed worker contracts matching reviewed inventories | 46 / 500 · 3 / 3 required annexes |
| Managed worker elapsed time | 311.453 s |
| Managed worker terminal policy outcomes | 46 awaiting independent confirmation · 454 held before retrieval |

## Two separate staging runs

The frozen catalogue contains 106 PolicyWatcher scopes and 394 Open Terms Archive declarations. Its SHA-256 is `be0ae69e3f3dadd0bd0f5082af6ad16853821f3cf079b97e0664cb5dc0fa8074`. Two Apple entries share one registered display URL but retrieve different HTML and PDF representations. The seed labels the HTML entry separately within the test database to preserve both exact scopes. The URLs and IDs are unchanged. Four previously reviewed policies fall outside this catalogue and were never substituted into it.

The diagnostic ran the acquisition code from `9541663` on a fresh isolated staging directory, with a 30-minute run budget, three workers, two-CPU affinity, 1.5 second per-origin pacing and origin hold on 429 or 503. It used pinned direct HTTP and HTTP/2. Renderer and annex requirements were outside this diagnostic. Body hashes cover retained decoded entities and were rehashed in a separate Python process. HTTP framing and declared-length parity were checked where available. The receipts retain response age and date when supplied. The 389 verified entities establish transport integrity within the scope of the observations. They cannot establish publisher freshness or prove legal scope.

The managed-worker rehearsal used the real scheduler and Next.js handler over a private Unix socket, with the packaged single hosted worker and the private staging database in observe/silent mode. The public-engine distribution was built for this rehearsal from source `0d5318d`. Only its distribution selection differs in the engine manifest from the earlier private candidate. Its archive SHA-256 is `d1ae43a55121c5456a55af8932f4f273847341d934de9f05c6245275f897b259`. The packaged manifest is `a02d1bc41472f3410816afe11653f7dbf519f26e628983573cc9472f91fd4042`. It began from empty baseline text on the 500 real scopes. The prior 50-policy reviewed contract file is pinned at `5452bfb5ab7d8b58d6b74d7ac883e79776b55f8317f55ffcebcb2641f281a523` and was applied only when ID, display URL and retrieval URL matched exactly. The catalogue was never edited. No production baselines, private records or secrets were copied.

The first strict seed collided on the Apple HTML/PDF pair and rolled back. The second seed used SQLite text timestamps, which caused the expected write-lock compare to refuse policy evaluation with `engine_context_changed`. The worker exited on SIGTERM after 145 failed policy evaluations. That run and its latest durable checkpoint remain isolated. Canonical epoch milliseconds were written at insert in a new database and asserted before dispatch. The corrected run is `6ec7d32b-dad6-41bf-a317-3cc34572b22e`. Launcher replay reused that exact run. The independent verifier checked the policy join, contract digests, retained body bytes and terminal results. The evidence records zero changes, public snapshots, outbox entries, analysis calls or claims. A 80,474,112-byte SQLite backup of the completed run was opened as an independent restore and all 48 table fingerprints, SQLite integrity and foreign-key checks matched.

## Scope-level follow-up

- **Coca-Cola.** Three HTTP 200 pages yielded the same 242-character navigation extraction. Each publisher page delegates its legal text through a distinct published OneTrust URL. Those URLs returned 404 under separate direct requests. An isolated, bounded Chromium render produced empty legal containers for all three. These are source-shell holds, even though the diagnostic emitted text.
- **Klarna.** The referral document returned HTTP 200 to the staged Engine 6 transport, with a cache Age of 69,058 seconds. Separate curl clients in staging and locally received HTTP 404. The active version remains unknown. The registered Balance scope currently shows a Cashback agreement title in the retained staging response. Both cases remain held for independent scope verification.
- **Bluesky.** The Privacy Policy and Terms of Service each had separate byte-identical publisher copies. The lxml reference captured 18 legal sections per policy and 34/46 links. Engine 6 matched 199/165 ordered units. Offline controls rejected a missing clause, missing link and changed breadcrumb on both. Both subsequently passed the inventory gate with newly obtained HTTP 200 entities in a separate staging run. They await an independent worker confirmation. The first canary preflight rejected a mistyped checksum. A second preflight rejected the inherited production-mode environment before dispatch. Both failures were preserved. The canary did not change the 500-policy run or add a qualification date.
- **Stripe.** Three unlocalized URLs reached English Netherlands pages from staging and returned Italian redirect targets to the separate local client. Direct requests to both explicit targets returned 200 and their main text hashes differed. The Italy Services Agreement produced identical main text in both environments, but its HTML declares `it-IT` and the legal title and text are in English. These results require explicit legal language and jurisdiction review, with no catalogue substitution.
- **PDF identity and coverage.** BRED and Cdiscount returned 200 representations without the required PDF signature. The transport excluded them from verified captures. A separate offline check of the primary AWS DPA recovered all ten pages but no hyperlink anchors in the Engine 6 derived representation. Poppler and MuPDF independently agreed on five native URL annotations across pages 1, 6, 7 and 9. This is a concrete completeness hold for the primary source. The same bytes passed the previous annex byte and ordered page-text checks. Those checks did not attest the PDF annotation links. [AWS PDF link evidence](aws-primary-pdf-links.json)

An LM Studio Qwen2.5 advisory also argued for complete independent contract coverage. Its suggestions to increase worker count and origin pressure are not operational evidence and were not adopted.

## Continuing the qualification

The [per-policy review queue](review-queue.json) reconciles the same 500 scope IDs. It identifies the next batch of 24 for independent reference review without removing hard cases. Each contract needs authoritative source identity, ordered clauses, table rows, exact fragments and annexes, plus falsification with missing or changed evidence. Direct and rendered diagnostics must stay separate until both establish the same reviewed scope. The AWS DPA link gate needs a separately retained annotation inventory tied to the exact PDF bytes, page and occurrence. It should hold when a link is absent, duplicated or retargeted, including when the PDF text is unchanged. Prototype and test the correction on a separate candidate before repeating the cohort.

Repeat the managed rehearsal against the full reviewed catalogue in at least three distinct Europe/Rome dates with at least 20 hours between eligible observations per source and at least 48 hours between first and last for each source. Track time-to-terminal for all 500 and count intentional review, recovered attempts and genuinely verified sources independently. A completed run status, retries, same-day replays and 304s do not create a fresh qualified day. Keep the exact candidate and corpus frozen, and retain failures in every window. For changed documents, exercise the analysis and independent verification stages on labelled evidence under a private configuration and test restore against the exact candidate before considering public cutover.

## Evidence and reproduction

- [Diagnostic receipt, with one row per policy](catalogue-window.json) and [read-only diagnostic verifier](verify-catalogue-window.py)
- [Managed-worker receipt](strict-500-verified.json), [interrupted attempt](first-strict-stop.json), [read-only verifier](verify-strict-500.py) and [backup restore](strict-500-restore.json)
- [Individual source decisions](source-cases.json), [Stripe locale receipts](stripe-locales.json), [Bluesky stage receipt](bluesky-live.json) and [next review batch](review-queue.json)
- [Exact-scope seed](seed-reviewed-500.py), [private launcher harness](strict-500.sh) and [backup verification script](verify-backup.py), [offline AWS PDF replay](replay-aws-primary-pdf.mts)

The diagnostic reused [the catalogue probe](../../../scripts/engine-catalogue-probe.ts) with `POLICYWATCHER_QA_RETAIN_ENTITIES=1`, the frozen [catalogue](../engine-v6-google-passages-2026-11-16/real-500-catalogue.json), a path-bound isolated database and publication and notifications disabled. There was a preflight failure because the staging shell lacks GNU time. Python child resource accounting was used for the actual run. No request had been sent before that recovery. Full publisher entities and test databases remain in the private staging evidence; the repository has only hashes, resulting states and reproduction scripts.

The catalogue diagnostic lint and project TypeScript checks passed locally, as did all 179 focused Engine 6 tests. No hosted application or public default changed in this qualification.
