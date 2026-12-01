# Engine 6 production-default decision, 30 November 2026

**HOLD.** The staging worker accounted for all 500 policies. Every policy stopped before HTTP acquisition because its source contract was missing. Engine 6 produced zero verified documents. The public service continues to use Stable.

## Final candidate after the inventory editor correction

The final code candidate is `61a3b39a37d3ec76ba30e0feae63e551d61afc8e`. Its ZIP has SHA-256 `045ae434f6701a8b6e82edbcef2e41891070e92ce296387f6a9dd5fe68f79895`. The editor now preserves the reviewed inventory when saving ordinary fields. A concurrent edit returns 409 and preserves the user's draft. A migrated SQLite handler test and five Chromium component checks covered preservation and replacement. The hosted build configuration bounds Next.js page workers and repairs executable permissions for newly generated Prisma schema engines. [Editor checks](contract-editor.json)

On a fresh isolated staging database the final candidate selected the same 500 scopes and returned the same result for each. Run `9cfcf7af-66a2-4613-9a94-0e14bd18ded3` processed 1,000 durable tasks in **192.613 seconds**, with **500 source-contract holds, zero provider HTTP responses and zero captured documents**. The launcher replay recovered that run. The migration and both rollback tests passed again on the final archive. Locally 1,865 application tests passed, 14 were skipped, and all 24 launcher tests passed. All six GitHub checks passed on the code revision. The first candidate's records below are retained for comparison. [Final candidate receipts](final-candidate.json) · [Final per-policy outcomes](final-500-scopes.json)

The same final ZIP also completed a managed Next.js build in a second isolated staging directory. The initial build configuration attempted 47 page workers and exhausted the SSH account's thread allowance. A two-worker run concurrent with another rehearsal also aborted during page collection. The successful final run used the bounded configuration, two-CPU affinity and sequential execution. In the compiled app an anonymous request to the cron page redirected (307); authenticated requests to the cron page, Engine page and admin API all returned 200. The API reported `engine6` as default and an active worker. This smoke used the compiled Next handler with a private socket on the staging host. hPanel did not switch either deployed site.

## First candidate and environment

| Boundary | Identity |
| --- | --- |
| Candidate code | `86fa7a35540790f49f6df9b34df282041679b4a8`, public-engine package built from a clean tree |
| Source ZIP SHA-256, verified after upload | `d661049d68249a11b29e35e2e7a05a1fc9a08e4103ec491c30d902f1da5cc646` |
| Packaged engine implementation | `cad2a95822d05c39adfb0bfb233f27c27855e837a7cfc7f586cf84f50fb84fa0` |
| Archived Stable fallback | PolicyWatcher 5.6.0, ZIP SHA-256 `11280f7864468e6d75009156c12f9f4f9f5c2f745926658d75220bc7576038d0` |
| Test environment | Private directory on the Hostinger staging account, dedicated SQLite files, observe mode and silent delivery |
| Network boundary | Authenticated HTTP over a private Unix socket. The adapter called the real Next.js cron handlers, instrumentation and worker. The hPanel reverse proxy and public staging web UI were outside this run. |

## Migration and rollback

The rehearsal used a transactionally consistent SQLite copy made from a read-only production connection. Both the candidate and archived Stable managed database-preparation scripts ran against that copy. All rows and original columns in 37 existing tables retained their hashes. Four new migration-ledger records were added and all original entries were preserved. Reapplying the upgrade was idempotent.

After a write to an Engine 6 table and a write to a legacy table, Stable's managed startup preparation preserved the contents of all 49 tables. The Prisma client shipped on the production host successfully read the added legacy row, updated it and read a real policy. The Engine 6 write survived. SQLite integrity passed with zero foreign-key errors. The clone was removed after the test.

A separate interrupted-run fixture tested the application rollback on the staging host after the 500-policy run. While a task held a reservation, Stable returned HTTP 409. Anonymous cancellation returned 403. An authenticated administrator cancelled the run, retained its checkpoint and released its reservation. Replaying the cancellation produced one audit entry in total. Stable then returned 200 for an explicitly empty scope. The 500-policy receipt was still complete. The hosted drill invoked the application handlers directly.

## The 500-policy result

The catalogue was frozen on 16 November. Its 500 distinct policy IDs and retrieval URLs combine the PolicyWatcher catalogue and Open Terms Archive declarations. The fixture included the 103 matching production policy texts, hashes, extraction anchors and their source-migration flags. Production had no Engine 6 contract table before migration. Its additive migration creates the table without inventing contracts for existing sources. The one legacy Apple contract on private Preview was explicitly scoped to that environment.

| Observed in staging | Result |
| --- | ---: |
| Catalogue policies selected and accounted for | 500 / 500 |
| Fetch tasks and policy tasks processed | 500 + 500 |
| Declared outcome `review` with `source_contract_missing` | 500 |
| Policies with an HTTP response or retained document | 0 |
| Claims, model invocations, changes, queued notifications | 0 |
| Database time from run creation to completion | 165.270 s |
| Duplicate scheduled runs after launcher replay | 0 |

The execution ID was `a12237d5-8df5-42bb-b784-e7e19bd88633`. The time measures scheduling, validation and durable review writes. A daily acquisition, extraction, analysis and verification rate cannot be derived from it. Each catalogue ID and its terminal outcome can be inspected in [the 500-policy receipt](500-scopes.json). The [migration, rollback, CI and launcher receipts](verification.json) record the other checks.

## Repairs and verification

The public candidate resolves the same default in cron and the administrator panel. A typed, idempotent receipt links accepted requests to the exact durable run. The scheduler checks deployment context, worker identity and notification mode. Switching off Engine 6 with an interrupted public run exposes a scoped, audited administrative rollback. New baselines and changes in the public candidate require reviewed evidence and editorial approval. The new build retains the separate private distribution.

On the code revision above, 1,864 Vitest tests passed and 14 were skipped. The 24 launcher tests and both TypeScript checks passed. Web lint reported 15 warnings and zero errors. All six GitHub checks passed for the code revision. A local synthetic test exercised editorial approval and before/after diff reconstruction. That result is separate from the 500 real-source rows.

The first staging preflight caught two macOS sidecar files in the SQL migrations copied for the preliminary rehearsal. Moving the sidecars out of the test source tree restored exact manifest verification. TCP loopback was refused even by a same-process control on the SSH account. The final ZIP includes a sandbox-only Unix socket transport and was verified after upload. An early migration drill held an SQLite connection open during Prisma schema preparation. Closing the measuring connection between phases allowed the native managed entry points to take their normal locks. The test used canonical millisecond timestamps for the two added witness rows.

## Next acceptance run

Prepare a reviewed source contract and independent expected-content inventory for each scope. Record the document, language, title, expected sections, clauses, tables, termination and linked annexes. Bind each reference to its source and version and make its reviewer and digest traceable. Validate the onboarding on a representative group covering HTML, PDF, fragments, tables and annexes. Keep historical baseline hashes and treat a source change as a separate review event.

Repeat the same 500 IDs using reviewed contracts. Count HTTP captures, retained evidence, validated documents, confirmed changes, model stages when applicable, review holds, retry cost and elapsed time separately. Reconcile each outcome against its expected path. A legitimately unchanged policy requires evidence of an unchanged document. A missing or truncated document requires a hold. Test confirmed change and approval paths on independently labelled examples and recheck the operational rollback on the exact archive proposed for promotion.

## Independent review

Three delegated code reviews covered routing, worker ownership and launcher receipts. Their findings led to a rollback cancellation path, protection for active runs belonging to a different implementation, header checks between capability discovery and dispatch, and correct seeding of historical anchors. LM Studio's locally loaded `inkling-2-mini-uncensored` separately reviewed the measured terminal counts and returned HOLD. Its suggested percentages and repeated-window thresholds are model recommendations. The cutover decision follows the observed zero acquired documents. The first local inference exhausted its output budget and the second returned a full response. [LM Studio advisory](lmstudio-advisory.json)

## Reproducing the checks

Use a fresh private qualification directory and a dedicated database on the staging account. Verify the candidate ZIP SHA-256 before extraction. Run the hosted preflight and environment gate with the staging origin, a unique sandbox credential, notification delivery disabled and the public-engine distribution enabled. The migration rehearsal takes production as a read-only backup source. For `--managed`, provide the archived Stable scripts, Prisma migrations, schema and package metadata under `rollback-source/` with a sandbox-only dependency tree. It verifies the archived initializer against the one installed in production.

On the dedicated cohort database, use `scripts/engine-staging-500.py` with the [frozen catalogue](../engine-v6-google-passages-2026-11-16/real-500-catalogue.json), then run the managed database preparation and generate the candidate Prisma client. Start `scripts/engine-staging-loopback.ts --unix` from the private staging directory. Use the packaged launcher with `--target staging --notifications silent --database "$PWD/staging.db" --env-file "$PWD/.env" --socket qualification.sock`, first with `--check`, then without. Repeat once to verify receipt reuse. After draining and stopping the worker, run `scripts/engine-staging-queue-rollback.ts` there with the V6 flag set to zero. Real production credentials are unnecessary for the route or cancellation tests.
