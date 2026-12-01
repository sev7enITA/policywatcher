from http.server import BaseHTTPRequestHandler
import importlib.util
import io
import json
import os
import socketserver
import sqlite3
import tempfile
import threading
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("scheduler", Path(__file__).with_name("hostinger-scheduled-scan.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class Response(io.BytesIO):
    status = 200

class SchedulerTests(unittest.TestCase):
    def test_smtp_is_compatible_with_explicit_api_contract(self):
        db = Path("/tmp/production.db")
        m.validate_environment({"POLICYWATCHER_DEPLOYMENT_TARGET":"production", "DATABASE_URL":"file:/tmp/production.db", "API_SECRET":"test", "SMTP_HOST":"smtp.example.test"}, db)
    def test_wrong_database_is_rejected(self):
        with self.assertRaises(m.ScanError): m.validate_environment({"POLICYWATCHER_DEPLOYMENT_TARGET":"production", "DATABASE_URL":"file:/tmp/wrong.db", "API_SECRET":"test"}, Path("/tmp/production.db"))
    def test_old_server_cannot_ignore_silent_mode(self):
        opener = Mock(); opener.open.return_value = Response(b'{"ok":true}')
        with self.assertRaises(m.ScanError): m.validate_capabilities("test", opener)
        self.assertEqual(opener.open.call_count, 1)
    def test_supported_contract(self):
        opener = Mock(); opener.open.return_value = Response(json.dumps({"contract":"scan-notifications-v1", "notificationModes":["silent","subscribers"]}).encode())
        m.validate_capabilities("test", opener)
        self.assertEqual(opener.open.call_args.args[0].get_method(), "GET")
    def test_silent_request_and_no_retry_on_timeout(self):
        opener = Mock(); opener.open.side_effect = TimeoutError()
        self.assertEqual(m.request_scan("test", opener, "silent"), (None, None))
        req = opener.open.call_args.args[0]
        self.assertEqual(json.loads(req.data), {"notificationMode":"silent"})
        self.assertEqual(req.get_header("X-policywatcher-engine"), "stable")
        self.assertIsNone(req.get_header("X-policywatcher-mode"))
        self.assertEqual(opener.open.call_count, 1)
    def test_partial_scan_does_not_suppress_full_inventory(self):
        rows = [{"status":"completed", "selectedRecords":50, "startedAt":900, "optionsJson":"{}"}]
        self.assertIsNone(m.should_skip(rows, 113, 1000))
    def test_recent_full_scan_prevents_duplicate(self):
        rows = [{"status":"completed", "selectedRecords":113, "startedAt":900, "optionsJson":"{}"}]
        self.assertEqual(m.should_skip(rows, 113, 1000), "recent_full_scan")
    def test_authenticated_redirect_is_rejected(self):
        with self.assertRaises(m.ScanError): m.NoRedirect().redirect_request(None,None,302,"",{},"https://other.example")


class DurableLauncherTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = Path(self.tmp.name).resolve()
        root = self.home / "domains/staging.policywatcher.online"
        path = root / "policywatcher-staging-data/staging.db"
        path.parent.mkdir(parents=True)
        env_path = root / "hbuilds/config/.env"
        env_path.parent.mkdir(parents=True)
        env_path.write_text(
            f"POLICYWATCHER_DEPLOYMENT_TARGET=staging\nDATABASE_URL=file:{path}\n"
            "API_SECRET=fixture\nPOLICYWATCHER_ENGINE_V6=1\nPOLICYWATCHER_ENGINE_NOTIFICATIONS=0\n"
        )
        self.db = sqlite3.connect(path)
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            CREATE TABLE Policy(id TEXT);
            INSERT INTO Policy VALUES ('a'), ('b');
            CREATE TABLE ScanRun(id TEXT, status TEXT, startedAt INTEGER);
            CREATE TABLE EngineRun(id TEXT PRIMARY KEY, requestKey TEXT UNIQUE, status TEXT,
                selected INTEGER, createdAt INTEGER, completedAt INTEGER,
                requestedBy TEXT, mode TEXT, notificationMode TEXT, channelMetadataJson TEXT);
            CREATE TABLE EngineTask(runId TEXT, kind TEXT, status TEXT, resultJson TEXT);
        """)
        self.expected_origin = "https://staging.policywatcher.online"
        self.posts = []
        self.timeout_after_enqueue = False
        self.run_status = "completed"
        self.mode = "silent"
        self.execution_mode = "observe"
        self.opener = Mock()
        self.opener.open.side_effect = self.serve
        binding = patch.object(m.urllib.request, 'build_opener', return_value=self.opener)
        binding.start()
        self.addCleanup(binding.stop)
        self.binding = binding

    def serve(self, request, timeout):
        if request.full_url == self.expected_origin + "/api/cron/check-all?runId=run-id":
            return Response(json.dumps({'engine':'engine6', 'runId':'run-id', 'mode': self.execution_mode, 'notificationMode': self.mode}).encode())
        self.assertEqual(request.full_url, self.expected_origin + "/api/cron/check-all")
        if request.get_method() == "GET":
            return Response(json.dumps({'contract':'scan-notifications-v1','notificationModes':['silent'],'engine':'engine6','mode':self.execution_mode}).encode())
        self.assertEqual(request.get_header("X-policywatcher-engine"), "engine6")
        self.assertEqual(request.get_header("X-policywatcher-mode"), self.execution_mode)
        key = request.get_header("Idempotency-key")
        self.assertTrue(key.startswith("server-scheduler:"))
        self.posts.append(key)
        self.db.execute("INSERT INTO EngineRun VALUES ('run-id', ?, ?, 2, 10, 20, 'scheduler', ?, ?, ?)",
                        (key, self.run_status, self.execution_mode, self.mode, '{"channel":"engine6"}'))
        self.db.executemany("INSERT INTO EngineTask VALUES ('run-id', 'policy', ?, ?)",
                            [('completed', '{"outcome":"unchanged"}'), ('completed', '{"outcome":"review"}')])
        self.db.commit()
        if self.timeout_after_enqueue:
            raise TimeoutError()
        receipt = Response(json.dumps({'engine':'engine6','accepted':True,'runId':'run-id','status':'queued','mode':self.execution_mode,'notificationMode':self.mode}).encode())
        receipt.status = 202
        return receipt

    def execute(self, check=False):
        return m.execute(self.home, check, 'silent', 'staging')

    def test_durable_run_id_and_outcomes_through_the_real_launcher(self):
        result = self.execute()
        self.assertEqual(result["httpStatus"], 202)
        self.assertEqual(result["scan"]["id"], "run-id")
        self.assertEqual(result["status"], "completed")
        self.assertEqual(result["policyOutcomes"], {"unchanged": 1, "review": 1})
        self.assertEqual(result["reviewHeldPolicies"], 1)
        self.assertEqual(self.execute()["scan"]["id"], "run-id")
        self.assertEqual(len(self.posts), 1)

    def test_timeout_after_commit_recovers_exact_key_without_resubmission(self):
        self.timeout_after_enqueue = True
        self.db.execute("INSERT INTO ScanRun VALUES ('wrong-stable-run','completed', 0)")
        self.db.commit()
        result = self.execute()
        self.assertIsNone(result["httpStatus"])
        self.assertEqual(result["scan"]["id"], "run-id")
        self.assertEqual(len(self.posts), 1)

    def test_completed_with_errors_reported_failed_even_if_policy_tasks_terminal(self):
        self.run_status = "completed_with_errors"
        self.assertEqual(self.execute()["status"], "failed")

    def test_task_denominator_incomplete_fails_receipt(self):
        result = self.execute()
        self.db.execute("DELETE FROM EngineTask WHERE resultJson LIKE '%review%'")
        self.db.commit()
        self.assertEqual(self.execute()["status"], "failed")
        self.assertEqual(len(self.posts), 1)

    def test_existing_scheduler_record_must_belong_to_managed_channel(self):
        self.execute()
        self.db.execute("UPDATE EngineRun SET channelMetadataJson=NULL")
        self.db.commit()
        with self.assertRaisesRegex(m.ScanError, "outside"):
            self.execute()
        self.assertEqual(len(self.posts), 1)

    def test_engine_receipt_cannot_point_to_unrelated_run(self):
        self.execute()
        with self.assertRaisesRegex(m.ScanError, 'disagrees'):
            m.wait_for_engine_run(self.db, self.posts[0], 'wrong-id', 202)

    def test_read_only_check_never_submits_scan(self):
        result = self.execute(check=True)
        self.assertEqual(result['status'], 'ready')
        self.assertEqual(result['engine'], 'engine6')
        self.assertEqual(self.posts, [])

    def test_server_rejects_mode_change_after_handshake_before_enqueue(self):
        def drift(request, timeout):
            if request.get_method() == "GET":
                return self.serve(request, timeout)
            self.assertEqual(request.get_header("X-policywatcher-engine"), "engine6")
            self.assertEqual(request.get_header("X-policywatcher-mode"), "observe")
            raise m.urllib.error.HTTPError(request.full_url, 409, "Conflict", {}, io.BytesIO(b'{"error":"scan_configuration_changed"}'))
        self.opener.open.side_effect = drift
        with self.assertRaisesRegex(m.ScanError, "HTTP 409"):
            self.execute()
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM EngineRun").fetchone()[0], 0)
        self.assertEqual(self.opener.open.call_count, 2)

    def test_staging_subscriber_delivery_is_rejected(self):
        with self.assertRaisesRegex(m.ScanError, 'silent'):
            m.execute(self.home, False, 'subscribers', 'staging')
        self.assertEqual(self.opener.open.call_count, 0)

    def make_sandbox(self):
        root = self.home / "domains/staging.policywatcher.online"
        sandbox = root / "engine6-private-qualification/cutover-test"
        sandbox.mkdir(parents=True)
        dbpath = sandbox / "staging.db"
        isolated = sqlite3.connect(dbpath)
        self.addCleanup(isolated.close)
        self.db.backup(isolated)
        self.db = isolated
        config = sandbox / ".env"
        config.write_text(f"POLICYWATCHER_DEPLOYMENT_TARGET=staging\nDATABASE_URL=file:{dbpath}\n"
                          "API_SECRET=fixture\nPOLICYWATCHER_ENGINE_V6=1\nPOLICYWATCHER_ENGINE_NOTIFICATIONS=0\n")
        self.expected_origin = "http://127.0.0.1:49152"
        return dbpath, config

    def test_explicit_qualification_uses_loopback_and_confirms_database(self):
        path, config = self.make_sandbox()
        def run():
            return m.execute(self.home, False, 'silent', 'staging', path, config, self.expected_origin)
        result = run()
        self.assertEqual(result['scan']['id'], 'run-id')
        self.assertEqual(result['httpStatus'], 202)
        self.assertTrue(run()['reusedRun'])
        self.assertEqual(len(self.posts), 1)
        self.assertEqual(self.opener.open.call_args.args[0].full_url, self.expected_origin + '/api/cron/check-all?runId=run-id')

    def test_real_unix_transport_through_authenticated_launcher(self):
        self.binding.stop()
        path, config = self.make_sandbox()
        previous = Path.cwd()
        os.chdir(path.parent)
        self.addCleanup(os.chdir, previous)
        requests = []

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format, *args):
                pass

            def reply(self, status, body):
                data = json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):
                requests.append((self.command, self.headers.get("Authorization"), self.path))
                self.reply(200, {"engine":"engine6", "mode":"observe", "notificationModes":["silent"], "contract":"scan-notifications-v1"})

            def do_POST(self):
                requests.append((self.command, self.headers.get("Authorization"), self.path))
                length = int(self.headers["Content-Length"])
                if (json.loads(self.rfile.read(length)) != {"notificationMode":"silent"}
                        or self.headers.get("X-PolicyWatcher-Mode") != "observe"):
                    self.reply(400, {}); return
                with m.closing(sqlite3.connect(path)) as db:
                    db.execute("INSERT INTO EngineRun VALUES ('local-id', ?, 'completed', 1, 10, 20, 'scheduler', 'observe', 'silent', ?)",
                               (self.headers['Idempotency-Key'], '{"channel":"engine6"}'))
                    db.execute("INSERT INTO EngineTask VALUES ('local-id','policy','completed',?)", ('{"outcome":"unchanged"}',))
                    db.commit()
                self.reply(202, {"engine":"engine6","accepted":True,"runId":"local-id","mode":"observe","notificationMode":"silent"})

        with socketserver.UnixStreamServer('qualification.sock', Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with patch.dict(os.environ, {"HTTP_PROXY":"http://127.0.0.1:2", "NO_PROXY":"", "no_proxy":""}), patch.object(m.socket, "create_connection", side_effect=AssertionError("unexpected TCP connection")):
                    result = m.execute(self.home, False, "silent", "staging", path, config, socket_path="qualification.sock")
            finally:
                server.shutdown()
                thread.join(3)
        self.assertEqual(result["scan"]["id"], "local-id")
        self.assertEqual(requests, [("GET","Bearer fixture","/api/cron/check-all"),("POST","Bearer fixture","/api/cron/check-all")])

    def test_unix_transport_rejects_non_socket_symlink_and_external_path(self):
        path, config = self.make_sandbox()
        socket = path.parent / "qualification.sock"
        socket.touch()
        with self.assertRaisesRegex(m.ScanError, "Unix socket"):
            m.execute(self.home, True, "silent", "staging", path, config, socket_path=socket)
        socket.unlink()
        socket.symlink_to(config)
        with self.assertRaisesRegex(m.ScanError, "selected staging"):
            m.execute(self.home, True, "silent", "staging", path, config, socket_path=socket)
        with self.assertRaisesRegex(m.ScanError, "selected staging"):
            m.execute(self.home, True, "silent", "staging", path, config, socket_path=self.home / "qualification.sock")
        with self.assertRaisesRegex(m.ScanError, "Only a staging"):
            m.execute(self.home, True, "silent", "production", path, config, socket_path=socket)
        self.assertEqual(self.opener.open.call_count, 0)

    def test_publish_opt_in_requires_matching_receipts(self):
        path, config = self.make_sandbox()
        config.write_text(config.read_text() + "POLICYWATCHER_ENGINE_PUBLICATION=1\n")
        with self.assertRaisesRegex(m.ScanError, 'execution mode'):
            m.execute(self.home, False, 'silent', 'staging', path, config, self.expected_origin)
        self.assertEqual(self.posts, [])
        self.execution_mode = "publish"
        result = m.execute(self.home, False, 'silent', 'staging', path, config, self.expected_origin)
        self.assertEqual(result['scan']['mode'], 'publish')
        self.assertEqual(result['scan']['notificationMode'], 'silent')
        self.assertTrue((config.parent / "scheduler-ops/scheduled-scan.lock").exists())
        self.assertFalse((self.home / "policywatcher-staging-ops").exists())

    def test_qualification_rejects_unacknowledged_timeout_even_if_local_row_exists(self):
        path, config = self.make_sandbox()
        self.timeout_after_enqueue = True
        with self.assertRaisesRegex(m.ScanError, 'acknowledged'):
            m.execute(self.home, False, 'silent', 'staging', path, config, self.expected_origin)
        self.assertEqual(len(self.posts), 1)

    def test_qualification_excludes_preview_origin_and_linked_database(self):
        path, config = self.make_sandbox()
        with self.assertRaisesRegex(m.ScanError, '127.0.0.1'):
            m.execute(self.home, False, 'silent', 'staging', path, config, 'https://staging.policywatcher.online')
        with self.assertRaisesRegex(m.ScanError, 'Only a staging'):
            m.execute(self.home, False, 'silent', 'production', path, config, self.expected_origin)
        import os
        os.link(path, path.parent / "alias.db")
        with self.assertRaisesRegex(m.ScanError, 'single link'):
            m.execute(self.home, False, 'silent', 'staging', path, config, self.expected_origin)
        self.assertEqual(self.opener.open.call_count, 0)

    def test_pending_run_times_out_and_is_not_replaced(self):
        self.db.execute("INSERT INTO EngineRun VALUES ('pending', 'server-scheduler:prior', 'queued', 2, 10, NULL, 'scheduler', 'observe', 'silent', ?)",
                        ('{"channel":"engine6"}',))
        self.db.commit()
        with patch.object(m, "MAX_WAIT_SECONDS", 1), patch.object(m.time, "monotonic", side_effect=[0, 0, 2]), patch.object(m.time, 'sleep'):
            with self.assertRaisesRegex(m.ScanError, "server-scheduler:prior"):
                self.execute()
        self.assertEqual(self.posts, [])

if __name__ == "__main__": unittest.main()
