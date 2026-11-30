"""Seed exactly the real-500 public catalogue into an empty isolated staging DB."""
import hashlib
import json
from pathlib import Path
import sqlite3
import sys

root = Path.cwd().resolve()
domains = Path.home() / "domains"
private = domains / "staging.policywatcher.online/engine6-private-qualification"
assert root.parent == private and root.name.startswith("cutover-")
target = root / "staging.db"
assert target.is_file() and target.resolve() == target and target.stat().st_nlink == 1
catalogue = Path(sys.argv[1]).read_bytes()
rows = json.loads(catalogue)["rows"]
assert len(rows) == len({r["id"] for r in rows}) == len({r["retrievalUrl"] for r in rows}) == 500
prod = domains / "policywatcher.online/policywatcher-data/production.db"
src = sqlite3.connect(prod.as_uri() + "?mode=ro", uri=True)
src.row_factory = sqlite3.Row
target_db = sqlite3.connect(target)
target_db.execute("PRAGMA foreign_keys=ON")
assert not target_db.execute("SELECT COUNT(*) FROM Policy").fetchone()[0]
matches = 0
contracts = 0
anchors = 0
has_contract_table = src.execute("SELECT 1 FROM sqlite_master WHERE name='EngineSourceContract'").fetchone()
with target_db:
    for row in rows:
        cid = hashlib.sha256(row["company"].encode()).hexdigest()
        target_db.execute("INSERT OR IGNORE INTO Company(id,name,slug,industry,website,updatedAt) VALUES(?,?,?,'qualification','',CURRENT_TIMESTAMP)", (cid,row["company"],cid))
        p = src.execute("SELECT * FROM Policy WHERE id=? AND url=? AND coalesce(retrievalUrl,url)=?", (row["id"],row["url"],row["retrievalUrl"])).fetchone()
        matches += int(p is not None)
        target_db.execute("""INSERT INTO Policy(id,companyId,name,type,jurisdiction,url,retrievalUrl,currentText,currentHash,dataStatus,lastCheckDate,lastSuccessfulCheckDate,sourceMigrationPending,updatedAt)
                            VALUES(?,?,?,?,?,?,?,?,?,'Configured',0,0,?,CURRENT_TIMESTAMP)""",
                          (row["id"],cid,row["name"],p["type"] if p else row["name"],p["jurisdiction"] if p else "Unconfirmed",
                           row["url"],row["retrievalUrl"],p["currentText"] if p else "",p["currentHash"] if p else hashlib.sha256(b"").hexdigest(), p["sourceMigrationPending"] if p else 0))
        if p:
            baseline = src.execute("SELECT policyId,baselineHash,profileHash,inputHash,input,sourceUrl,capturedAt,updatedAt FROM ExtractionBaseline WHERE policyId=?", (p["id"],)).fetchone()
            if baseline:
                target_db.execute("INSERT INTO ExtractionBaseline(policyId,baselineHash,profileHash,inputHash,input,sourceUrl,capturedAt,updatedAt) VALUES(?,?,?,?,?,?,?,?)", tuple(baseline))
                anchors += 1
        if p and has_contract_table:
            contract = src.execute("SELECT policyId,contractJson,contractHash,reviewedBy,updatedAt FROM EngineSourceContract WHERE policyId=?", (p["id"],)).fetchone()
            if contract:
                target_db.execute("INSERT INTO EngineSourceContract(policyId,contractJson,contractHash,reviewedBy,updatedAt) VALUES(?,?,?,?,?)", tuple(contract))
                contracts += 1
print(json.dumps({"catalogueSha256":hashlib.sha256(catalogue).hexdigest(),"policies":len(rows),"matchingProductionBaselines":matches,"matchingProductionContracts":contracts,"matchingExtractionAnchors":anchors}))
