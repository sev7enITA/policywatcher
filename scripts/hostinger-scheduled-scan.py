#!/usr/bin/env python3
"""Server-local scan launcher. No digest, no secret arguments, no HTTP retry.

Run --check before installing in hPanel. Notification mode must be explicit;
silent suppresses scan-triggered subscriber and administrator email.
The production database, credentials and receipts stay on the hosting account.
"""
import argparse
from contextlib import closing
from datetime import datetime, timezone
import fcntl
import http.client
import json
import os
from pathlib import Path
import re
import shlex
import socket
import sqlite3
import stat
import time
import tempfile
import urllib.error
import urllib.parse
import urllib.request

ORIGIN = "https://policywatcher.online"
MIN_INTERVAL_MS = 24 * 60 * 60 * 1000
MAX_WAIT_SECONDS = 20 * 60


class ScanError(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ScanError("Authenticated endpoint redirected; request stopped")


class QualificationSocketHandler(urllib.request.HTTPHandler):
    def __init__(self, path):
        super().__init__()
        self.path = path
        self.identity = path.stat()

    def http_open(self, request):
        if request.host != "127.0.0.1:1":
            raise ScanError("Unexpected qualification socket origin")
        path, identity = self.path, self.identity

        class Connection(http.client.HTTPConnection):
            def connect(self):
                current = path.lstat()
                if not os.path.samestat(current, identity) or current.st_uid != os.geteuid():
                    raise ScanError("Qualification socket changed during the request")
                # The Hostinger account path can exceed the AF_UNIX sun_path limit.
                address = path.name if Path.cwd() == path.parent else str(path)
                self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
                try:
                    self.sock.settimeout(self.timeout)
                    self.sock.connect(address)
                except BaseException:
                    self.close()
                    raise
        return self.do_open(Connection, request)


def qualification_socket(path, directory):
    candidate = Path(path).absolute()
    if candidate != directory / "qualification.sock" or candidate.resolve() != candidate:
        raise ScanError("Expected qualification.sock in the selected staging database directory")
    info = candidate.lstat()
    if not stat.S_ISSOCK(info.st_mode) or info.st_uid != os.geteuid() or info.st_nlink != 1:
        raise ScanError("Qualification socket must be a single-link Unix socket owned by the current user")
    return candidate


def response_json(response):
    payload = response.read(65_537)
    if len(payload) > 65_536:
        raise ScanError("Scheduler response exceeds the receipt size limit")
    return json.loads(payload)


def read_environment(path):
    values = {}
    for line in path.read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        tokens = shlex.split(value, comments=True)
        values[key.strip()] = tokens[0] if tokens else ""
    return values


def validate_environment(values, database, target='production'):
    if values.get("POLICYWATCHER_DEPLOYMENT_TARGET") != target:
        raise ScanError("Deployment target mismatch")
    if target not in ("production", "staging"):
        raise ScanError("Unsupported deployment target")
    configured = values.get("DATABASE_URL", "")
    if not configured.startswith("file:") or Path(configured[5:]).resolve() != database.resolve():
        raise ScanError("Database path does not match the configured target")
    secret = values.get("API_SECRET", "")
    if not secret or "\n" in secret or "\r" in secret:
        raise ScanError("A valid server-side API_SECRET is required")


def connect(database):
    db = sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True, timeout=15)
    db.row_factory = sqlite3.Row
    return db


def read_runs(db):
    return [dict(row) for row in db.execute("SELECT * FROM ScanRun ORDER BY startedAt DESC LIMIT 100")]


def should_skip(runs, policy_count, now_ms):
    for row in runs:
        if row["status"] == "running":
            expiry = row.get("leaseExpiresAt") or (row["startedAt"] + 24 * 60 * 60 * 1000)
            if expiry > now_ms:
                return "scan_already_running"
        if row["status"] != "completed" or row.get("selectedRecords") != policy_count:
            continue
        try:
            options = json.loads(row.get("optionsJson") or "{}")
        except (ValueError, TypeError):
            continue
        if not isinstance(options, dict) or options.get("companySlug"):
            continue
        if now_ms - row["startedAt"] < MIN_INTERVAL_MS:
            return "recent_full_scan"
    return None


def safe_result(row):
    fields = ("id", "status", "startedAt", "completedAt", "selectedRecords", "uniqueSources",
              "uniqueAvailableSources", "uniqueUnavailableSources", "errorRecords")
    return {key: row.get(key) for key in fields}


def validate_capabilities(secret, opener, notification_mode="silent", origin=ORIGIN, execution_mode="observe"):
    req = urllib.request.Request(origin + "/api/cron/check-all", headers={
        "Authorization": "Bearer " + secret, "Accept": "application/json",
    })
    try:
        with opener.open(req, timeout=20) as response:
            payload = response_json(response)
        if not isinstance(payload, dict) or payload.get("contract") != "scan-notifications-v1":
            raise ScanError("Scan notification contract is not supported; no scan was requested")
        engine = payload.get("engine", "stable")
        expected = {"engine6": {"silent"}, "stable": {"silent", "subscribers"}}.get(engine) if isinstance(engine, str) else None
        if expected is None or not isinstance(payload.get("notificationModes"), list) or sorted(payload["notificationModes"], key=str) != sorted(expected) or notification_mode not in expected:
            raise ScanError("Unsupported engine or notification mode; no scan was requested")
        if engine == "engine6" and payload.get("mode") != execution_mode:
            raise ScanError("Engine 6 execution mode disagrees with the authenticated handshake")
        return engine
    except (urllib.error.URLError, TimeoutError, ValueError, AttributeError) as error:
        raise ScanError("Scan notification contract could not be verified; no scan was requested") from error


def request_scan(secret, opener, notification_mode, engine="stable", request_key=None, origin=ORIGIN, execution_mode="observe"):
    req = urllib.request.Request(origin + "/api/cron/check-all", data=json.dumps({"notificationMode": notification_mode}).encode(), headers={
        "Authorization": "Bearer " + secret, "Content-Type": "application/json",
        "User-Agent": "PolicyWatcher-Server-Scheduler/3.0",
        "X-PolicyWatcher-Engine": engine,
        **({"X-PolicyWatcher-Mode": execution_mode} if engine == "engine6" else {}),
        **({"Idempotency-Key": request_key} if request_key else {}),
    })
    try:
        with opener.open(req, timeout=90) as response:
            try:
                payload = response_json(response) if engine == "engine6" else json.loads(response.read())
            except ValueError:
                if engine == "engine6":
                    raise ScanError("Engine 6 enqueue receipt is not JSON")
                return response.status, None
            if not isinstance(payload, dict):
                if engine == "engine6":
                    raise ScanError("Engine 6 enqueue receipt is invalid")
                return response.status, None
            if engine == "engine6":
                run_id = payload.get("runId")
                if response.status != 202 or payload.get("accepted") is not True or payload.get("engine") != "engine6" or not isinstance(run_id, str) or not run_id:
                    raise ScanError("Engine 6 enqueue receipt is invalid")
                if payload.get("mode") != execution_mode or payload.get("notificationMode") != notification_mode:
                    raise ScanError("Engine 6 enqueue receipt has unexpected execution or delivery mode")
                return response.status, run_id
            if payload.get("engine") == "engine6" or payload.get("runId") and not payload.get("scanRunId"):
                raise ScanError("Scan engine changed during dispatch")
            return response.status, payload.get("scanRunId")
    except urllib.error.HTTPError as error:
        # A proxy timeout may leave the durable scan running. Do not resubmit.
        with error:
            if error.code == 409:
                try:
                    conflict = json.loads(error.read(1024))
                except (ValueError, TypeError):
                    conflict = None
                if isinstance(conflict, dict) and conflict.get("error") == "scan_configuration_changed":
                    raise ScanError("Scan configuration changed after handshake (HTTP 409)")
            return error.code, None
    except (urllib.error.URLError, TimeoutError):
        return None, None


def wait_for_scan(db, before_ids, request_ms, scan_id, http_status):
    deadline = time.monotonic() + MAX_WAIT_SECONDS
    while time.monotonic() < deadline:
        rows = read_runs(db)
        candidates = [row for row in rows if (
            row["id"] == scan_id if scan_id else
            row["id"] not in before_ids and row["startedAt"] >= request_ms - 2000
        )]
        if candidates:
            row = candidates[-1]
            if row["status"] == "completed":
                return {"status": "completed", "httpStatus": http_status, "scan": safe_result(row)}
            if row["status"] == "failed":
                raise ScanError("Persisted scan failed; inspect ScanRun on the server")
        elif time.monotonic() > deadline - MAX_WAIT_SECONDS + 30:
            raise ScanError("No persisted scan appeared; request was not retried")
        time.sleep(10)
    raise ScanError("Scan completion not observed within 20 minutes; request was not retried")


def read_engine_run(db, request_key, mode):
    row = db.execute(
        "SELECT id, status, selected, createdAt, completedAt, mode, notificationMode, channelMetadataJson FROM EngineRun "
        "WHERE requestKey = ? AND requestedBy = 'scheduler' AND mode = ? AND notificationMode = 'silent'",
        (request_key, mode),
    ).fetchone()
    if not row:
        return None
    result = dict(row)
    metadata = json.loads(result.pop("channelMetadataJson") or "{}")
    if not isinstance(metadata, dict) or metadata.get("channel") != "engine6":
        raise ScanError("Scheduled receipt is outside the managed Engine 6 channel")
    return result


def wait_for_engine_run(db, request_key, response_id, http_status, mode="observe"):
    started = time.monotonic()
    while time.monotonic() - started < MAX_WAIT_SECONDS:
        row = read_engine_run(db, request_key, mode)
        if row:
            if response_id and response_id != row["id"]:
                raise ScanError("EngineRun ID disagrees with persisted idempotency key")
            if row["status"] not in ("queued", "running"):
                outcomes = {}
                holds = 0
                hold_reasons = {}
                all_succeeded = True
                for task in db.execute("SELECT status, resultJson FROM EngineTask WHERE runId=? AND kind='policy'", (row["id"],)):
                    payload = json.loads(task["resultJson"] or "{}")
                    outcome = payload.get("outcome") if isinstance(payload, dict) else None
                    if task["status"] == "completed" and isinstance(outcome, str) and outcome:
                        label = outcome
                        if outcome == "review" or (outcome == "assessment_already_recorded" and payload.get("previousOutcome") == "review"):
                            holds += 1
                            for reason in payload.get("reasons") or []:
                                if isinstance(reason, str):
                                    hold_reasons[reason] = hold_reasons.get(reason, 0) + 1
                    else:
                        all_succeeded = False
                        label = task["status"]
                    outcomes[label] = outcomes.get(label, 0) + 1
                terminal = row["status"] == "completed" and all_succeeded and sum(outcomes.values()) == row["selected"]
                return {"status": "completed" if terminal else "failed", "engine": "engine6",
                        "httpStatus": http_status, "scan": row, "policyOutcomes": outcomes,
                        "reviewHeldPolicies": holds, "reviewReasons": hold_reasons}
        elif time.monotonic() - started >= 30:
            raise ScanError("EngineRun not found for scheduled request key; no retry sent")
        time.sleep(10)
    raise ScanError(f"EngineRun terminal result not observed within 20 minutes for {request_key}; no retry sent")


def staging_fixture_file(root, path, name):
    fixture_root = root / "engine6-private-qualification"
    candidate = Path(path).absolute()
    if (fixture_root.resolve() != fixture_root or candidate.resolve() != candidate
            or candidate.parent.parent != fixture_root or not re.fullmatch(r"cutover-[A-Za-z0-9_-]{1,80}", candidate.parent.name)
            or candidate.name != name
            or not candidate.is_file() or candidate.stat().st_nlink != 1):
        raise ScanError("Expected an existing canonical staging qualification file with a single link")
    return candidate


def execute(home, check_only, notification_mode, target="production", database_path=None, env_file=None, loopback_origin=None, socket_path=None):
    domain = "policywatcher.online" if target == "production" else "staging.policywatcher.online"
    origin = "https://" + domain
    root = home / "domains" / domain
    db_path = "policywatcher-data/production.db" if target == "production" else "policywatcher-staging-data/staging.db"
    database = root / db_path
    config = root / "hbuilds/config/.env"
    if database_path or env_file or loopback_origin or socket_path:
        if target != "staging" or not database_path:
            raise ScanError("Only a staging qualification database can be selected explicitly")
        database = staging_fixture_file(root, database_path, "staging.db")
        if socket_path:
            if loopback_origin:
                raise ScanError("Choose one staging qualification transport")
            socket_path = qualification_socket(socket_path, database.parent)
            # The HTTP Host is logical. QualificationSocketHandler only opens AF_UNIX.
            loopback_origin = "http://127.0.0.1:1"
        if not loopback_origin or not re.fullmatch(r"http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}", loopback_origin) or int(loopback_origin.rsplit(":", 1)[1]) > 65535:
            raise ScanError("Qualification requires an explicit http://127.0.0.1:PORT origin")
        origin = loopback_origin
        config = staging_fixture_file(root, env_file or database.parent / ".env", ".env")
        if config.parent != database.parent:
            raise ScanError("Qualification environment and database must be in the same directory")
    values = read_environment(config)
    validate_environment(values, database, target)
    if notification_mode not in ("silent", "subscribers"):
        raise ScanError("An explicit notification mode is required")
    if socket_path:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), QualificationSocketHandler(socket_path), NoRedirect())
    else:
        opener = urllib.request.build_opener(NoRedirect())
    if target == "staging" and notification_mode != "silent":
        raise ScanError("Staging scans must be silent")
    mode = "publish" if values.get("POLICYWATCHER_ENGINE_PUBLICATION") == "1" else "observe"
    engine = validate_capabilities(values["API_SECRET"], opener, notification_mode, origin, mode)
    if (values.get("POLICYWATCHER_ENGINE_V6") == "1") != (engine == "engine6"):
        raise ScanError("Configured engine disagrees with the endpoint handshake")
    if engine == "engine6" and values.get("POLICYWATCHER_ENGINE_NOTIFICATIONS") != "0":
        raise ScanError("Managed Engine 6 scheduler requires disabled notifications")
    if database_path and engine != "engine6":
        raise ScanError("Staging qualification requires the Engine 6 endpoint")
    state_dir = home / ("policywatcher-ops" if target == "production" else "policywatcher-staging-ops")
    if database_path:
        state_dir = database.parent / "scheduler-ops"
    state_dir.mkdir(mode=0o700, exist_ok=True)
    state_dir.chmod(0o700)
    with (state_dir / "scheduled-scan.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {"status": "skipped", "reason": "launcher_already_running"}
        with closing(connect(database)) as db:
            runs = read_runs(db)
            count = db.execute("SELECT COUNT(*) FROM Policy").fetchone()[0]
            if not count:
                raise ScanError("No policies in the selected database")
            skip = should_skip(runs, count, int(time.time() * 1000))
            request_key = None
            prior = None
            if engine == "engine6":
                # The engine tracks nextDueAt per policy, including early confirmations.
                hour = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H")
                request_key = f"server-scheduler:{hour}" if mode == "observe" else f"server-scheduler:publish:{hour}"
                if skip == "recent_full_scan":
                    skip = None
                # A launcher timeout or restart never abandons its outstanding run.
                pending = db.execute(
                    "SELECT requestKey FROM EngineRun WHERE requestedBy='scheduler' "
                    "AND mode=? AND notificationMode='silent' AND requestKey LIKE 'server-scheduler:%' "
                    "AND status IN ('queued','running') ORDER BY createdAt LIMIT 1", (mode,)
                ).fetchone()
                if pending:
                    request_key = pending["requestKey"]
                prior = read_engine_run(db, request_key, mode)
                if prior:
                    skip = "existing_engine_run"
            elif db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='EngineRun'").fetchone():
                if db.execute("SELECT 1 FROM EngineRun WHERE status IN ('queued','running') LIMIT 1").fetchone():
                    skip = "engine_run_active"
            if check_only:
                return {"status": "ready", "policyCount": count, "nextRunWouldSkip": skip,
                        "origin": origin, "engine": engine, "mailConfigured": bool(values.get("SMTP_HOST")), "notificationMode": notification_mode, "digestInvoked": False}
            if prior:
                if database_path:
                    # Verify that this specific receipt is also visible to the loopback runtime.
                    status_url = origin + "/api/cron/check-all?" + urllib.parse.urlencode({"runId": prior["id"]})
                    req = urllib.request.Request(status_url, headers={"Authorization": "Bearer " + values["API_SECRET"]})
                    with opener.open(req, timeout=20) as response:
                        receipt = response_json(response)
                    if (not isinstance(receipt, dict) or receipt.get("runId") != prior["id"] or receipt.get("engine") != "engine6"
                            or receipt.get("mode") != mode or receipt.get("notificationMode") != notification_mode):
                        raise ScanError("Existing qualification receipt does not match the loopback runtime")
                result = wait_for_engine_run(db, request_key, prior["id"], None, mode)
                result["reusedRun"] = True
                return result
            if skip:
                return {"status": "skipped", "reason": skip, "policyCount": count}
            request_ms = int(time.time() * 1000)
            http_status, scan_id = request_scan(values["API_SECRET"], opener, notification_mode, engine, request_key, origin, mode)
            if engine == "engine6":
                if database_path and not scan_id:
                    raise ScanError(f"Qualification requires an acknowledged run ID for {request_key} to bind the local database")
                if http_status not in (None, 202, 502, 503, 504):
                    raise ScanError("Engine enqueue rejected (HTTP %s)" % http_status)
                return wait_for_engine_run(db, request_key, scan_id, http_status, mode)
            if http_status == 409:
                return {"status": "skipped", "reason": "concurrent_scan", "httpStatus": 409}
            if http_status in (400, 401, 403, 404, 405, 429):
                raise ScanError("Scan endpoint rejected request (HTTP %s)" % http_status)
            return wait_for_scan(db, {row["id"] for row in runs}, request_ms, scan_id, http_status)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Validate configuration and read-only API capability without starting a scan")
    parser.add_argument("--notifications", required=True, choices=("silent", "subscribers"))
    parser.add_argument("--target", choices=("production", "staging"), default="production")
    parser.add_argument("--database", type=Path, help="Staging qualification SQLite database")
    parser.add_argument("--env-file", type=Path, help="Dedicated staging qualification .env file")
    parser.add_argument("--socket", type=Path, help="Isolated staging qualification.sock (run from the cutover directory on Hostinger)")
    parser.add_argument("--origin", help="Loopback HTTP origin of the isolated staging process")
    args = parser.parse_args()
    os.umask(0o077)
    try:
        result = execute(Path.home(), args.check, args.notifications, args.target, args.database, args.env_file, args.origin, args.socket)
        exit_code = int(result["status"] == "failed")
    except (ScanError, OSError, ValueError, sqlite3.Error) as error:
        result = {"status": "failed", "reason": str(error) if isinstance(error, ScanError) else type(error).__name__}
        exit_code = 1
    result["transport"] = "unix-http" if args.socket else ("loopback-http" if args.origin else "https")
    result["notificationMode"] = args.notifications
    result["checkedAt"] = datetime.now(timezone.utc).isoformat()
    if not args.check:
        state = Path.home() / ("policywatcher-ops" if args.target == "production" else "policywatcher-staging-ops")
        if args.database:
            try:
                root = Path.home() / "domains/staging.policywatcher.online"
                state = staging_fixture_file(root, args.database, "staging.db").parent / "scheduler-ops" if args.target == "staging" else None
            except (ScanError, OSError):
                state = None
        if state and state.is_dir():
            with tempfile.NamedTemporaryFile(mode="w", dir=state, delete=False) as handle:
                json.dump(result, handle, indent=2)
                handle.write("\n")
            Path(handle.name).replace(state / "scheduled-scan-last.json")
    print(json.dumps(result))
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
