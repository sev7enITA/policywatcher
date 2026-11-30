# Engine 6 individual policy qualification

30 November 2026 · Private staging campaign

**All 50 reviewed policies confirmed in private staging, including all five required PDF annexes.** [Read the result of each policy](CASES.md)

The preceding [50-policy canary](../live50-pdf-extraction/README.md) left 29 policy inventories in review and 21 pending confirmation. This follow-up keeps every previous receipt and checks the cases against independently retained publisher documents. The revised inventories distinguish the HTML, its exact link occurrences and the contents of each required annex.

```mermaid
flowchart LR
  O[Publisher response] --> B[Entity bytes and SHA-256]
  B --> H[Document identity and ordered HTML units]
  B --> P[Required PDF bytes and page evidence]
  H --> I[Match independent source inventory]
  P --> D[Match ordered page units and reviewed field positions]
  D --> I
  I --> C[Second live observation after one hour]
  I -->|Missing or ambiguous evidence| R[Private review]
  C --> V[Confirmed baseline in private staging]
```

## HTML, links and controls

Eight Anthropic policies and five Google policies matched their independent HTML inventories after revisiting publisher metadata, article boundaries and nested lists. The Google controls removed actual footnotes, table rows, conditions and clauses. The HTML extractor also retained both occurrences of the Apple Siri introduction and held when one was removed. Separate audits passed for Stripe, Wise, both OpenAI HTML policies and the AWS Privacy Notice. [Anthropic evidence](anthropic-offline.json) · [Google evidence](google-offline.json) · [Other HTML evidence](other-html-offline.json) · [Apple evidence](apple-siri-offline.json)

The Zoom Privacy Statement now accepts 13 exact self-link variants covering 34 occurrences. Both publisher paths returned HTTP 200 through their ordinary flows and resolved to the same canonical document, matching targets and text at all twelve fragments involved. An unknown query still fails. A separately reviewed same-origin canonical path covered the Salesforce self-link after the publisher redirected the registered source URL. [Zoom publisher route and target evidence](zoom-publisher-equivalence.json) · [Zoom replay](zoom-offline.json) · [Salesforce parent replay](salesforce-parent-offline.json)

The Klarna HTML checks retained version, publication date, applicability text, nested clauses and final table rows. Five linked alternate PDF views returned HTTP 404 during separate checks. A separate check from the staging host found six HTTP 404 responses, including the SMS document's alternate view. The buttons remain in the URL inventory. The separately declared arbitration annex has its own PDF byte and coverage controls. [Klarna HTML and alternate-view observations](klarna-html-offline.json) · [Staging alternate rendition checks](klarna-staging-alternate-renditions.json)

## The 29-policy live follow-up

Run `ad18213a-5e81-4ec7-9fc5-680e733e2d6a` used commit `1daa35d` and the [29 reviewed source contracts](29-contract-decisions.json). On the staging host, a single worker independently verified 29 fresh HTTP 200 entities in 64.905 seconds. All five required PDF byte digests matched. AWS, Klarna and OpenAI also passed the annex inventory gate. Twenty-seven policies moved to independent confirmation. Atlassian and Salesforce remained in review.

Run `de381908-36f7-42c1-841d-288d970d8a4f` later confirmed all 27 on this same isolated database after the one-hour minimum interval. [27 per-policy confirmations](interim-27-confirmations.json)

The run used a new isolated staging database in observe/silent mode, with no AI calls, public changes, snapshots or outbox entries. The standalone Next.js build completed on the host and both Node package entry points loaded the packaged PDFium binary. [Policy receipt](staging-29.json) · [PDF receipt](staging-29-annexes.json)

## Atlassian and Salesforce PDF geometry

These PDFs show why text equality alone can miss incorrect processing. Associating the same date or role with the wrong signer preserves the words while changing the interpretation. The revised contracts pin the raw publisher PDF, ordered text units and the fresh positioned runs. A reviewed projection consumes every observed text run and visible text widget once. Changed bytes, missing or repeated spans, moved positions and changed assembly fail. The retained evidence records the original and reviewed transcript digests separately.

| Case | Independent layout evidence | Candidate coverage |
| --- | --- | --- |
| Atlassian DPA | Poppler page layout plus MuPDF table cells and widget appearance. The 26 fields match their visible values. Page 17 binds the date fields to their own rows. | 20 pages, 323 units and 1,161 text or widget spans. |
| Salesforce Privacy Statement DPA | MuPDF independently ordered the seven disputed pages. PDF.js and MuPDF agreed on the positions of 44 painted signature boxes. Poppler layout matched the other ten pages. | 17 pages, 297 units and 429 positioned spans across the seven corrected pages. |

The signed-form receipts attest text and visible placement against the reviewed bytes. Cryptographic signature validity was outside this check. The final integrated code passed 1,896 local tests including rejection of duplicate, missing, moved and unknown fields. Fourteen tests were skipped. The full acquisition replay of both retained parent documents and both archived PDFs passed with network access denied. [Contracts](positioned-contracts.json) · [Ordinary pipeline replay](positioned-replay.json) · [Atlassian field appearance](atlassian-widget-appearance.json) · [Atlassian page 17 cells](atlassian-page17-cells.json) · [Salesforce layout](salesforce-layout.json) · [Salesforce image positions](salesforce-signature-positions.json)

## Preservation of earlier confirmations

The 21 pending cases from run `36181058-ac5b-4fa2-b24c-667429bdeb68` were confirmed on their original build in run `c8fd058d-dec4-4d3b-8bde-b7359ef017e4`. Every parent had a pair of verified HTTP 200 observations with matching document and profile. Pair gaps were 3,628.652 to 3,712.535 seconds. The earlier confirmation attaches to its original implementation and has its own separate database. [21 per-policy confirmations](previous-candidate-21-confirmations.json)

## First observation on one candidate

The consolidated run on commit `9541663c210274018cd8e5d12d9b902a0fa56805` used the same 50 source URLs in a fresh isolated staging database. Between 08:29:11 and 08:30:56 Europe/Rome, the worker obtained 50/50 fresh HTTP 200 responses and verified each stored entity digest. All 50 individual inventories qualified for independent confirmation. All five required annexes passed both the byte check and the reviewed structural inventory across 51 pages, including 27 pages with positioned layout evidence. End-to-end worker time was 104.466 seconds. The single-worker fetch completion p95 was 100.069 seconds from enqueue, including queue time.

The contract collection's SHA-256 is `5452bfb5ab7d8b58d6b74d7ac883e79776b55f8317f55ffcebcb2641f281a523`. The source archive transferred to staging has SHA-256 `dde8e77b7dc7e7195af15027bc9c69a2f142a3e168834c78205504d72147fe6a`. The engine manifest is `af229ce02561477213444cb43ca95cb6653c1e8d287a658469a14cfde235e358`. The same staged candidate and contract hashes are required for the second real observation.

[Per-policy live receipt](staging-50-first-observation.json) · [Required annex page evidence](staging-50-required-annexes.json) · [Independent entity verification](verify-staging-50-first.py) · [Independent annex verification](verify-staging-50-annexes.py)

## Consolidated confirmations and worker recovery

Run `067cd34a-ea69-42ae-9027-91cea48a99b8` confirmed 50 of 50 policies on the same engine and source contracts. The independent database verifier checked the retained bytes, extracted text hashes, complete transport, contract and acquisition profile for both HTTP 200 observations of each policy. Individual observation pairs were 3,683.329 to 3,991.820 seconds apart. Sixteen pairs also matched at the raw-byte level. All five required annexes kept the same PDF digest, projected text digest and expected geometric evidence across both observations.

The worker process was interrupted after storing 44 of the second-run acquisitions. The original wrapper reported exit 137. A fresh worker resumed the same durable run after the outstanding lease expired, with one expired attempt recorded. All 44 previously completed fetch results retained their original digests. Two runs exist in the qualification database, with zero public changes, public snapshots, model invocations or outbox entries. Two defects in the first read-only verification scripts, a shadowed function name and an incorrect attempt-table name, were corrected and the saved evidence was checked again.

The verified result applies to the declared evidence scope of these 50 policies and the five required annexes. The 500-policy daily capacity gate and live generation and publication qualification remain open. [Case-by-case table](CASES.md) · [Confirmation receipts](staging-50-confirmations.json) · [Recovery receipt](staging-worker-recovery.json) · [Independent confirmation verifier](verify-staging-50-confirmations.py)

## Authenticated staging read check

The final Next.js standalone build compiled on the staging host. Its CommonJS and ESM PDFium entry points initialized from the packaged, hash-matched WASM. The compiled admin page and API were also checked over a private Unix socket using a SQLite backup and an isolated fixture session. Anonymous access returned 401, the admin page and API returned 200, and all 50 exact stored contracts matched their digests. The API showed Preview as the default and publication disabled. The proxy rejected a publish request from the test harness because it had no trusted client identity. Public changes, snapshots, outbox entries and model calls stayed at zero. The initial TCP loopback attempt and the subsequent untrusted login attempt were retained as failures of those test paths. [Admin read checks](staged-admin-read-check.json)

## Advisory cross-checks

The Antigravity desktop session returned an advisory review with `Orchestrator Gemini 4 Neon High` selected. It challenged coordinate frames, invisible text, PDF widget appearance versus stored values, overlapping slot assignments and word-boundary errors. It also separated visual field placement from signature authentication. The measured checks above were executed locally and in staging.

LM Studio's Qwen2.5 3B Instruct returned an advisory review about geometry drift, repeated spans and unsupported widgets. Its suggestion that span accounting could establish signature authenticity was rejected. Two other local calls, Inkling 2 Mini Uncensored and Qwen3.8 27B Uncensored, exhausted their token budgets without visible answers.
