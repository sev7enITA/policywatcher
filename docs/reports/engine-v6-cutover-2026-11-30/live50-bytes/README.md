# Engine 6 live staging canary with retained HTTP entity bytes

30 November 2026. **Acquisition byte integrity passed. Document coverage and annex handling remain open.** The private canary ran Engine 6 commit `85ebd39d436552cbe529c402ba5c9579ba71840d` in observe/silent mode on the staging host. It used an isolated migrated SQLite database, an empty comparison baseline and 50 distinct public publisher URLs. Three worker loops ran the durable tasks. This setup measures initial retrieval, extraction, evidence and review decisions. Assessing claims and sustained daily throughput requires further testing.

| Measure | Observed on staging |
| --- | --- |
| Scope | 50 enqueued and 50 terminal policy tasks. The pinned contracts matched their stored SHA-256 on all 50. |
| Initial acquisition | 50 HTTP 200 observations. Seven selected direct HTTP/1 responses and 43 selected HTTP/2 responses. |
| Byte integrity | 50/50 decoded HTTP entities matched their saved SHA-256 independently in Python. The validator also verified byte counts and the content-addressed envelope and entity artifacts. |
| Timing | 86.175 seconds from run enqueue to completion. The fetch queue-to-completion p95 was 82.366 seconds. This p95 measures the fetch task, including queue wait. |
| Coverage | 50/50 referred to review. 46 reported sequence differences, 43 unexpected units and 30 missing reference units. These categories overlap. |
| Equal-byte control | In 16/50 cases the independent reference curl response had the same decoded SHA-256 as the engine response. All 16 still encountered coverage mismatches. This locates a discrepancy in document boundary or unit interpretation for that subset. The assessment does not assign each discrepancy to the reference projection or the extraction without document-level adjudication. |
| Linked annexes | Five contracts scoped a specific PDF. Klarna's arbitration opt-out PDF matched the independent byte digest. AWS, OpenAI and Atlassian linked to different origins and the worker retained the explicit cross-origin hold. Salesforce's independently resolved reference required a redirect and the worker recorded attachment acquisition failure. All five parent policies went to review. |
| Effects | Zero AI invocations, policy changes, public snapshots or notification outbox entries. SQLite quick check and foreign-key check passed. |

## How the references were prepared

A separate curl pass on staging recorded response time, effective URL, type, byte count and SHA-256 for 74 candidate sources. Responses supplied the material for selecting the 50 reference scopes before Engine 6 started. The selected records include 45 documents with no designated PDF and five documents with a designated linked PDF. That is the test scope, not an assertion that the other documents lack any related resources. The authoring pass preserved the title, section markers and final text from the reference scope. A separate DOM projection produced inventory units. Poppler read the linked PDFs, and SHA-256 tied each annex to the retrieved bytes. One candidate Zoom link hit the redirect limit during reference preparation and was excluded from the five designated annexes before the cohort was frozen.

PolicyWatcher’s draft authoring tool validated all 50 contracts. They were attributed to `codex-scope-review-staging`. This records the delegated review of scope and sources. The independent inventory units remain provisional pending adjudication of the observed differences. Publisher documents, full draft contracts and runtime reports stay in the private qualification directory. The [staging receipt](staging-receipt.json) carries policy URLs, hashes and outcomes. The [read-only verifier](verify-live50.py) independently reconstructs the document and annex byte digests.

The review’s 95% initial capture criterion was met. The live qualification is **HOLD** because document coverage remains unconfirmed, four annexes were not acquired by the engine, and the cohort recorded no completed analysis or verification of policy changes. Stable remains the public default. The conditional public video is pending a successful qualification.

[Gemini’s canary proposal](../ontograph/gemini-neon-review.md)
