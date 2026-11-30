#!/usr/bin/env bash
set -euo pipefail
umask 077
case "$PWD" in "$HOME/domains/staging.policywatcher.online/engine6-private-qualification/cutover-daily500-"*) ;; *) exit 2;; esac
export PATH=/opt/alt/alt-nodejs22/root/usr/bin:$PATH
set -a
. ./.env
set +a
test "$DATABASE_URL" = "file:$PWD/staging.db"
test "$POLICYWATCHER_ENGINE_PUBLICATION" = 0
test "$POLICYWATCHER_ENGINE_NOTIFICATIONS" = 0
node_modules/.bin/tsx scripts/hosted-preview-preflight.mjs
node scripts/hostinger-environment-gate.mjs --target staging --phase runtime > env-gate.json
taskset -c 0,1 node --import tsx scripts/engine-staging-loopback.ts --unix > route-worker.log 2>&1 &
worker_pid=$!
trap 'kill -TERM "$worker_pid" 2>/dev/null || true; wait "$worker_pid" || true' EXIT
for ((i=0;i<45;i++)); do
  if [ -S qualification.sock ]; then break; fi
  kill -0 "$worker_pid"
  sleep 1
done
args=(--target staging --notifications silent --database "$PWD/staging.db" --env-file "$PWD/.env" --socket qualification.sock)
python3 scripts/hostinger-scheduled-scan.py "${args[@]}" --check | tee launcher-check.json
python3 scripts/hostinger-scheduled-scan.py "${args[@]}" | tee launcher-run.json
python3 scripts/hostinger-scheduled-scan.py "${args[@]}" | tee launcher-replay.json
