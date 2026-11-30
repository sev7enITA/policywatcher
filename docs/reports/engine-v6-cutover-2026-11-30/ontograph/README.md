# Engine 6 candidate with the OntoGraph report model, 30 November 2026

| Evidence | Observed result |
| --- | --- |
| Native checkout | OntoGraph revision `804d3ec04940b09016ce199bc3c52a650e7135ae`. With networking denied on macOS, native validation passed all 10 probes. The local TypeScript consumer passed the same cases. |
| Candidate identity | Engine implementation `2c074adc2cd193e5ef7ce64bc6d249dd0393d0f357c9076040c35519bb06215f`. Model SHA-256 `5df707e00f3bf4c78338fa6798491be365da2afca873eea47fdb41942de9c8ac`. Scoped rules SHA-256 `9ed652f571ae7194b22020054003a9356a5e46079c61847182bb04d540a109dc`. |
| Native ontology features | 13 SKOS concepts and one scheme, with nine resolved broader links. The source-contract field reaches both reporting controls and the report application. The native impact traversal returned six path prefixes and five unassessed edges. |
| Staging observation | Read the actual policy and fetch task records of run `9cfcf7af-66a2-4613-9a94-0e14bd18ded3` in its isolated staging SQLite database. The new report consumer evaluated 500 distinct policy IDs. All 500 held on both checks. Every fetch recorded `source_contract_missing`. |
| Scope of that observation | Read-only interpretation of the November 30 staging run. Zero new fetches, zero new model calls and zero newly qualified sources. The deployed staging application and public site were untouched. The earlier migration and rollback receipts identify their own archive. |
| Application checks | Isolated tests exercised the authenticated report handler, cross-run claim isolation, an unsupported interpretation, exact and incomplete synthetic inventories, absent capture references, unknown categories and date roles. |

The complete local Vitest run passed 1,880 tests and skipped 14. Both application and critical-test TypeScript checks passed. The Engine 6 production decision remains open pending reviewed source contracts and a successful end-to-end qualification on the target corpus.

## Repeat the staging observation

The two probes included here are the sources used for this receipt. The Python probe opens the existing isolated database in read-only mode and asserts the original run ID, selected denominator, unique policy IDs and recorded reason. It emits only the fields used by the ontology consumer. The JavaScript probe imports the candidate implementation and asserts both outcomes for every row.

From the candidate checkout, build the probe using the project dependencies:

```sh
proof=docs/reports/engine-v6-cutover-2026-11-30/ontograph
qa_dir=$(mktemp -d)
node_modules/.bin/esbuild "$proof/check-scope-facts.mjs" \
  --alias:pw-ontology-module=./src/lib/engine/ontologyReport.ts \
  --bundle --platform=node --target=node22 --outfile="$qa_dir/probe.cjs"
```

On the staging account, place the bundle and `read-scope-facts.py` outside the served application. Use Bash to propagate errors from either process:

```sh
set -o pipefail
python3 read-scope-facts.py "$STAGING_QUALIFICATION_DB" | node probe.cjs
```

Observed totals were `rows=500`, `sourceContractHolds=500`, `parentInventoryHolds=500`. The staging database reader SHA-256 was `6f0a04c9d051da297b657a1fbbbe75f610fbdead8ae28527e0aa6b123210404b`. The original temporary bundle SHA-256 was `6b7d1645a11c3daa2ce2eb76057ada52b5b81ac111ee905a4a5b3d311dfac7a8`. esbuild source-path comments can vary across checkouts.

[Original run and per-policy outcomes](../final-500-scopes.json) · [Model, semantics and native reproduction](../../../../research/ontograph/README.md)
