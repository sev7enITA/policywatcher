"""Verify each stored annex against its emitted native link and independent contract digests."""
from base64 import b64decode
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import sqlite3

root = Path.cwd().resolve()
assert root.parent.name == "engine6-private-qualification" and root.name.startswith("cutover-pdf-links-20261130-")
database = root / "output/engine-channels/annex-five.db"
db = sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)
db.execute("PRAGMA query_only=ON")
assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
assert db.execute("PRAGMA foreign_key_check").fetchall() == []
base = json.loads((root / "annex-five-result.json").read_bytes())
report = base["report"]
contracts_raw = (root / "annex-reviewed-overlay.json").read_bytes()
assert sha256(contracts_raw).hexdigest() == base["contractSha"]
contracts = {p["id"]: p for p in json.loads(contracts_raw)}
assert report["status"] == "completed" and len(contracts) == report["selected"] == len(report["rows"]) == 5
assert set(contracts) == {row["policyId"] for row in report["rows"]}

def artifact(key):
    stored, size = db.execute("SELECT bodyJson,byteCount FROM EngineArtifact WHERE id=?", (key,)).fetchone()
    payload = stored.encode()
    assert len(payload) == size and sha256(payload).hexdigest() == key
    return json.loads(payload)

def js_json(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False)

def native_digest(capture):
    encoded = [js_json([link["page"], link["destination"], *link["rect"]]) for link in capture["links"]]
    encoded.sort(key=lambda text: text.encode("utf-16-be", "surrogatepass"))
    return sha256(js_json([1,capture["pageCount"],encoded]).encode()).hexdigest()

details=[]
for row in report["rows"]:
    policy = contracts[row["policyId"]]
    wanted, = policy["contract"]["completenessInventory"]["attachments"]
    annex_pin = wanted["coverage"]["reviewedPdfLinks"]
    status = row["acquisition"] or {}
    body = artifact(status["artifactId"]) if status.get("artifactId") else {}
    parent_bytes = b64decode(artifact(body["entity"]["artifactId"]),validate=True) if body.get("entity") else b''
    parent_sha = sha256(parent_bytes).hexdigest() if parent_bytes else None
    if parent_sha:
        assert parent_sha == body["entity"]["sha256"]
    matches = [annex for annex in body.get("attachments",[]) if annex["url"]==wanted["url"]]
    assert len(matches)<=1
    annex = matches[0] if matches else {}
    entity = b64decode(annex["bytesBase64"],validate=True) if annex.get("bytesBase64") else b''
    capture = annex.get("pdfLinks") or {}
    bytes_sha = sha256(entity).hexdigest() if entity else None
    digest = native_digest(capture) if capture else None
    matched = bool(capture and entity.startswith(b'%PDF-') and bytes_sha==capture["pdfSha256"]==annex_pin["pdfSha256"]
                   and annex_pin["linksSha256"]==digest and annex_pin["count"]==len(capture["links"]) and capture["unresolved"]==0)
    detail = (row["ontology"]["coverage"] or {}).get("detail") or {}
    if row["outcome"]=="confirmation_pending":
        assert status["httpStatus"]==200 and parent_sha and matched and detail["matchedAttachments"]==1
    details.append({"policyId":row["policyId"],"sourceUrl":policy["retrievalUrl"],"annexUrl":wanted["url"],
        "status":row["status"],"outcome":row["outcome"],"reasons":row["reasons"],"observedAt":status.get("observedAt"),
        "parentHttpStatus":status.get("httpStatus"),"parentSha256":parent_sha,
        "annexHttpStatus":annex.get("status"),"annexSha256":bytes_sha,"pdfPages":capture.get("pageCount"),
        "nativeLinks":len(capture["links"]) if capture else None,"linksSha256":digest,
        "annexDocumentSha256":(annex.get("document") or {}).get("hash"),"nativePinMatches":matched})
assert not any(base["effects"].values())
print(json.dumps({"runId":report["runId"],"implementation":base["implementation"],"contractSha256":base["contractSha"],
                  "status":report["status"],"elapsedMs":report["elapsedMs"],"outcomes":dict(Counter(r["outcome"] for r in details)),
                  "matchedNativeLinkPins":sum(r["nativePinMatches"] for r in details),
                  "totalMatchedNativeLinks":sum(r["nativeLinks"] for r in details if r["nativePinMatches"]),
                  "effects":base["effects"],"policies":details},indent=2,ensure_ascii=False))
