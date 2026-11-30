"""Independently reconcile the scheduler receipt, scope, contract and retained entity bytes."""
from base64 import b64decode
from collections import Counter
from hashlib import sha256
import json
from math import ceil
from pathlib import Path
import sqlite3

root = Path.cwd().resolve()
assert root.parent.name == "engine6-private-qualification" and root.name.startswith("cutover-daily500-strict-")
database = root / "staging.db"
assert database.is_file() and not database.is_symlink()
db = sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)
db.row_factory = sqlite3.Row
db.execute("PRAGMA query_only=ON")

def load(file):
    return json.loads((root / file).read_bytes())

def artifact(pointer):
    row = db.execute("SELECT bodyJson, byteCount FROM EngineArtifact WHERE id=?", (pointer,)).fetchone()
    assert row, pointer
    payload = row["bodyJson"].encode()
    assert len(payload) == row["byteCount"] and sha256(payload).hexdigest() == pointer
    return json.loads(payload)

catalogue_raw = (root / "real-500-catalogue.json").read_bytes()
catalogue = json.loads(catalogue_raw)["rows"]
catalogue_by_id = {row["id"]: row for row in catalogue}
seed = load("strict-seed.json")
release = load("release-manifest.json")
launcher, replay = load("launcher-run.json"), load("launcher-replay.json")
run, = db.execute("SELECT * FROM EngineRun")
assert run["id"] == launcher["scan"]["id"] == replay["scan"]["id"] and replay["reusedRun"] is True
assert run["selected"] == len(catalogue_by_id) == 500 and run["status"] == "completed"
assert run["mode"] == "observe" and run["notificationMode"] == "silent"
assert db.execute("PRAGMA integrity_check").fetchall()[0][0] == "ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
rows = []
fetch_elapsed = []
for row in db.execute("""SELECT p.policyId,p.status,p.resultJson,p.inputJson,f.resultJson AS fetchResult,f.completedAt,f.createdAt,f.attempt
                         FROM EngineTask AS p JOIN EngineTask AS f ON f.id=p.dependencyId
                         WHERE p.runId=? AND p.kind='policy' AND f.kind='fetch'""", (run["id"],)):
    registered = catalogue_by_id[row["policyId"]]
    outcome = json.loads(row["resultJson"] or "{}")
    observation = json.loads(row["fetchResult"] or "{}")
    task_input = json.loads(row["inputJson"])
    assert task_input["sourceUrl"] == registered["retrievalUrl"]
    installed = seed["contractHashes"].get(row["policyId"])
    assert task_input["contractHash"] == installed
    if installed:
        saved, = db.execute("SELECT contractJson,contractHash FROM EngineSourceContract WHERE policyId=?", (row["policyId"],))
        assert sha256(saved["contractJson"].encode()).hexdigest() == installed == saved["contractHash"]
        assert json.loads(saved["contractJson"]) == task_input["contract"]
        assert task_input["forceFresh"] is True
    else:
        assert outcome["reasons"] == ["source_contract_missing"] and not observation["httpStatus"]
    body = artifact(observation["artifactId"]) if observation.get("artifactId") else {}
    entity_sha, entity_size = None, None
    if body.get("entity"):
        pointer = body["entity"]
        entity = b64decode(artifact(pointer["artifactId"]), validate=True)
        entity_sha, entity_size = sha256(entity).hexdigest(), len(entity)
        assert entity_size > 0 and entity_sha == pointer["sha256"]
    coverage = observation.get("coverage") or {}
    proof = observation.get("transportProof") or {}
    byte_proof = bool(entity_sha) and observation.get("httpStatus") == 200 and not observation.get("notModified")
    complete_transport = (byte_proof and proof.get("scope") == "origin_response" and proof.get("streamEnd") == "observed"
                          and proof.get("framing") == "complete" and proof.get("lengthCheck") in ("matched", "not_declared")
                          and proof.get("decoding") != "failed")
    expected = {a["url"]: a["bytesSha256"] for a in (task_input["contract"] or {}).get("completenessInventory", {}).get("attachments", [])}
    actual = {}
    for attachment in body.get("attachments", []):
        assert attachment["url"] not in actual
        actual[attachment["url"]] = sha256(b64decode(attachment["bytesBase64"], validate=True)).hexdigest()
    matched = coverage.get("state") == "matched_reviewed_reference" and observation.get("eligible") is True
    if matched:
        assert complete_transport and actual == expected
        assert outcome["outcome"] == "confirmation_pending"
    if installed and isinstance(row["completedAt"], int) and isinstance(row["createdAt"], int):
        fetch_elapsed.append(row["completedAt"] - row["createdAt"])
    rows.append({"id": registered["id"], "retrievalUrl": registered["retrievalUrl"], "contractHash": installed,
                 "status": row["status"], "outcome": outcome.get("outcome"), "reasons":outcome.get("reasons", []),
                 "retainedVerifiedHttp200": bool(complete_transport), "httpStatus": observation.get("httpStatus"),
                 "entitySha256": entity_sha, "entityBytes": entity_size, "matchedReviewedInventory": matched,
                 "expectedAnnexCount": len(expected), "matchedAnnexCount": sum(actual.get(k) == digest for k, digest in expected.items()),
                 "acquisitionAttempts": row["attempt"], "observedAt": observation.get("observedAt")})
assert len(rows) == 500 and {r["id"] for r in rows} == set(catalogue_by_id)
effects = {t: db.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in (
    "EngineOutbox", "PolicyChange", "PolicySnapshot", "AiModelInvocation", "EngineClaim", "EngineClaimEvidence")}
assert not any(effects.values())
fetch_elapsed.sort()
print(json.dumps({"runId": run["id"], "status": run["status"], "mode": run["mode"], "notificationMode": run["notificationMode"],
                  "elapsedMs": run["completedAt"] - run["createdAt"], "createdAtMs": run["createdAt"], "completedAtMs": run["completedAt"],
                  "selected": len(rows), "admittedContracts": seed["admitted"], "catalogueSha256": sha256(catalogue_raw).hexdigest(),
                  "release": release, "archiveSha256": load("strict-identity.json")["archiveSha256"], "databaseBytes": database.stat().st_size,
                  "verifiedHttp200Entities": sum(r["retainedVerifiedHttp200"] for r in rows),
                  "matchedReviewedInventories": sum(r["matchedReviewedInventory"] is True for r in rows),
                  "outcomes": dict(Counter(r["outcome"] for r in rows)), "reasons": dict(Counter(code for r in rows for code in r["reasons"])),
                  "expectedAnnexes": sum(r["expectedAnnexCount"] for r in rows), "matchedAnnexes":sum(r["matchedAnnexCount"] for r in rows),
                  "fetchElapsedP95MsFromEnqueueAdmitted": fetch_elapsed[ceil(len(fetch_elapsed)*.95)-1],
                  "effects": effects,"launcherReplayReusedRun": True,
                  "ledger": sorted(rows, key=lambda row: row["id"])}, indent=2, ensure_ascii=False))
