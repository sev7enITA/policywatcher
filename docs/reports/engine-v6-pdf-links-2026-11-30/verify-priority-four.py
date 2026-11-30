"""Rehash the original live entities for four independently reviewed HTML policies."""
from base64 import b64decode
from hashlib import sha256
import json
from pathlib import Path
import sqlite3

root=Path.cwd().resolve()
assert root.parent.name=="engine6-private-qualification" and root.name.startswith("cutover-pdf-links-20261130-")
path=root/"output/engine-channels/priority-four.db"
db=sqlite3.connect(path.as_uri()+"?mode=ro",uri=True)
db.execute("PRAGMA query_only=ON")
assert db.execute("PRAGMA integrity_check").fetchall()==[("ok",)]
assert db.execute("PRAGMA foreign_key_check").fetchall()==[]
source=json.loads((root/"priority-four-result.json").read_bytes())
report=source["report"]
assert report["status"]=="completed" and len(report["rows"])==report["selected"]==4
assert sha256((root/"priority-four-contracts.json").read_bytes()).hexdigest()==source["contractSha"]

def artifact(key):
    contents,byte_count=db.execute("SELECT bodyJson,byteCount FROM EngineArtifact WHERE id=?",(key,)).fetchone()
    encoded=contents.encode()
    assert len(encoded)==byte_count and sha256(encoded).hexdigest()==key
    return json.loads(contents)

rows=[]
for row in report["rows"]:
    acquisition=row["acquisition"]
    body=artifact(acquisition["artifactId"])
    raw=b64decode(artifact(body["entity"]["artifactId"]),validate=True)
    digest=sha256(raw).hexdigest()
    proof=body["transportProof"]
    assert digest==body["entity"]["sha256"] and sha256(body["document"]["text"].encode()).hexdigest()==body["document"]["hash"]
    assert acquisition["httpStatus"]==200 and acquisition["eligible"] and proof["framing"]=="complete" and proof["streamEnd"]=="observed"
    assert proof["scope"]=="origin_response" and proof["lengthCheck"] in ("matched","not_declared")
    assert row["ontology"]["coverage"]["state"]=="matched_reviewed_reference" and row["outcome"]=="confirmation_pending"
    rows.append({"policyId":row["policyId"],"sourceUrl":row["sourceUrl"],"outcome":row["outcome"],"httpStatus":acquisition["httpStatus"],
        "entitySha256":digest,"documentSha256":body["document"]["hash"],"observedAt":acquisition["observedAt"],"coverage":row["ontology"]["coverage"]["state"]})
assert not any(source["effects"].values())
print(json.dumps({"runId":report["runId"],"elapsedMs":report["elapsedMs"],"implementation":source["implementation"],
    "contractSha256":source["contractSha"],"selected":len(rows),"matchedPrimaryInventories":len(rows),
    "addedQualificationDays":0,"effects":source["effects"],"rows":rows},indent=2))
