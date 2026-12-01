# Public Engine 6 routing and rollback

This procedure applies to a public-engine package with the verified runtime configuration. The private Preview has its own database and worker boundary.

## How to verify a scheduled run

1. Authenticate to `GET /api/cron/check-all`. The reply identifies the engine, supported notification modes and, for Engine 6, the execution mode. With `POLICYWATCHER_ENGINE_PUBLICATION=0` scheduled runs observe. With the explicit value `1`, scheduled runs can produce evidence for editorial approval. Subscriber notifications stay silent in both modes.
2. The launcher sends the selected engine and mode back as preconditions and supplies an idempotency key. A worker outage rejects new Engine 6 work. An accepted request returns HTTP 202, a run ID and its status URL. Use the same key and scope when reconciling a lost response.
3. Check the saved run and its individual policy results. A terminal run can contain held sources. The cron panel's manual scan records observations. An administrator can separately request a run with publication gates when enabled.

## Return to Stable with active Engine 6 work

1. Keep the verified public candidate package and its database in place during the switch. Set `POLICYWATCHER_ENGINE_V6=0` explicitly and restart the application with its existing target, origin, archive identity and canonical database. The Stable scheduler and admin scan reject starts while an Engine 6 run remains queued or running.
2. Sign in as an administrator and open **Engine 6**. The rollback view lists each eligible interrupted public run. Inspect the run ID, status, scope count and mode. Enter a reason of 20–2000 characters and choose **Cancel remaining tasks** for the specific run.
3. The panel sends `POST /api/admin/engine` with `action: "rollback-cancel"`, `runId` and `note`. The transaction checks the public workspace and run metadata, revokes task lease tokens, releases policy and origin reservations, closes active attempts and records `engine_rollback_cancelled` in the admin audit log. It retains completed results, captures, checkpoints and reviews. Repeating the request for the same cancelled run returns its terminal status.
4. Refresh the rollback view, verify each intended cancellation and check that the scheduler handshake reports `stable`. The same database can then accept a Stable scan. Outstanding work with missing or foreign provenance requires investigation and remains outside the rollback cancellation action.
