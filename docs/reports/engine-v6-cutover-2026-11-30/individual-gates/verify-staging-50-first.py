"""Independently re-hash decoded entity bytes directly from the staging database."""
from base64 import b64decode
from collections import Counter
from hashlib import sha256
import json
from math import ceil
from pathlib import Path
import sqlite3

root = Path.cwd()
assert root.parent.name == "engine6-private-qualification" and root.name.startswith("cutover-live50-")
database = (root / "output/engine-channels/final50.db").resolve()
db = sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)
db.execute("PRAGMA query_only = ON")
result = json.loads(Path("final50-result.json").read_text())
report = result["report"]
manifest = json.loads(Path("final50-contracts.json").read_text())
policies = {item["id"]: item for item in manifest}
assert len(policies) == report["selected"] == len(report["rows"]) == 50
assert policies.keys() == {item["policyId"] for item in report["rows"]}
assert db.execute("PRAGMA quick_check").fetchall() == [("ok",)]
assert db.execute("PRAGMA foreign_key_check").fetchall() == []

def artifact(digest):
    if not digest:
        return None
    row = db.execute("SELECT bodyJson, byteCount FROM EngineArtifact WHERE id=?", (digest,)).fetchone()
    assert row, digest
    data = row[0].encode("utf8")
    assert len(data) == row[1] and sha256(data).hexdigest() == digest
    return json.loads(data)

def verify_entity(body):
    if body and body.get("entity"):
        pointer = body["entity"]
        entity = b64decode(artifact(pointer["artifactId"]), validate=True)
        digest = sha256(entity).hexdigest()
        assert entity and digest == pointer["sha256"]
        return digest, len(entity)
    return None, None

details = []
for row in report["rows"]:
    policy = policies[row["policyId"]]
    acquisition = row["acquisition"] or {}
    body = artifact(acquisition.get("artifactId"))
    digest, size = verify_entity(body)
    snapshot = row["ontology"]
    assert bool(digest) == (snapshot["integrity"]["status"] == "verified")
    if digest:
        assert snapshot["integrity"]["sha256"] == digest and snapshot["integrity"]["byteCount"] == size
    contract = policy["contract"]["completenessInventory"]
    actual = {att["url"]: sha256(b64decode(att["bytesBase64"], validate=True)).hexdigest() for att in (body or {}).get("attachments", [])}
    expected = {att["url"]: att["bytesSha256"] for att in contract["attachments"]}
    checks = {r["rule"]: r["decision"] for r in snapshot["checks"]}
    coverage = snapshot["coverage"] or {}
    detail = coverage.get("detail") or {}
    if checks.get("parent-inventory") == "allow":
        assert digest and coverage["state"] == "matched_reviewed_reference"
        assert detail["state"] == "matched_reviewed_inventory"
        assert detail["expectedAttachments"] == detail["matchedAttachments"] == len(expected)
        assert expected == actual
    details.append({"policyId":row["policyId"],"source":policy["retrievalUrl"],"status":row["status"],
        "taskOutcome":row["outcome"],"reasons":row["reasons"],"error":row["error"],"httpStatus":acquisition.get("httpStatus"),
        "entitySha256":digest,"referenceEntityMatch":digest == policy["receivedSha256"],"byteCount":size,"checks":checks,
        "coverage":coverage.get("state"),"inventoryState":detail.get("state"),
        "expectedAttachments":expected,"actualAttachments":actual,
        "attachmentErrors":(body or {}).get("attachmentErrors", [])})
elapsed = sorted(row["elapsedMs"] for row in result["perFetch"] if row["elapsedMs"] is not None)
scrape = {"runId":report["runId"],"implementation":result["implementation"],"contractFileSha256":result["contractFileSha256"],
  "status": report["status"],"runElapsedMs": report["elapsedMs"],"fetchElapsedP95MsFromEnqueue":elapsed[ceil(len(elapsed)*.95)-1] if elapsed else None,
  "policyCount":len(details),"verifiedEntityBytes":sum(bool(r["entitySha256"]) for r in details),
  "freshVerifiedCaptures":sum(bool(r["entitySha256"]) and r["httpStatus"]==200 for r in details),
  "annexPolicies":sum(bool(r["expectedAttachments"]) for r in details),
  "annexPoliciesBytesMatch":sum(bool(r["expectedAttachments"]) and r["expectedAttachments"]==r["actualAttachments"] for r in details),
  "parentInventoryAllowed":sum(r["checks"]["parent-inventory"]=="allow" for r in details),
  "outcomes":dict(Counter(r["taskOutcome"] for r in details)),"sideEffects":result["effects"],"policies":details}
Path("final50-receipt.json").write_text(json.dumps(scrape,indent=2)+"\n")
print(json.dumps({key:value for key,value in scrape.items() if key!="policies"}))
