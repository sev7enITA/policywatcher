# Independent confirmations on the prior staging candidates

30 November 2026 · Same-day observations

The full-catalogue staging database retained a pending baseline for each of its 46 admitted policies. The original authenticated scheduler route selected exactly those scopes after the last one-hour interval elapsed. Run `76939a74-69a9-4a4b-bf43-c976387bc7c7` completed in 89.310 seconds and recorded `observed_baseline_ready` for all 46 with no review holds. The original 500-scope run and its 454 contract holds remain in the same database.

The independent read-only verifier recomputed both HTTP entity hashes and both document hashes per policy. Each pair preserved the same source scope, contract, acquisition profile, transport and extracted document. Captured annexes retained matching byte and document hashes. Pair gaps ranged from **3,675.801 to 3,898.586 seconds**. This receipt belongs to implementation `a02d1bc41472f3410816afe11653f7dbf519f26e628983573cc9472f91fd4042`.

A separate run `c7ab5473-f94c-4675-990a-239ffe1a2f4b` confirmed both Bluesky policies in their original database and implementation `af229ce02561477213444cb43ca95cb6653c1e8d287a658469a14cfde235e358`. The verification measured gaps of **3,665.597 and 3,665.850 seconds** and the same evidence conditions.

Both runs were observe/silent and created zero public snapshots, changes, outbox entries or AI invocations. The initial read-only verifier failed on a SQLite result assignment and an intermediate receipt used the wrong output identity and classification for its second pair. The final verifier checks the explicit original implementation identities and the actual stored outcome. No acquisitions were repeated to correct those receipts.

These confirmations belong to the prior candidates. They do not transfer to the candidate with the new native PDF-link gate. They add zero qualification dates to the frozen 500-policy campaign.

[46 original-candidate pairs](strict-confirmations-verified.json) · [Two Bluesky pairs](bluesky-confirmations-verified.json) · [Read-only replay verifier](verify-confirmation-pairs.py)
