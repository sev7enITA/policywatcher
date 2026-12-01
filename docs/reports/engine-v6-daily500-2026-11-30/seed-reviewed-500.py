"""Onboard the frozen public catalogue and import only exact reviewed scope matches."""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
from time import time_ns

root = Path.cwd().resolve()
assert root.parent == Path.home() / "domains/staging.policywatcher.online/engine6-private-qualification"
assert root.name.startswith("cutover-daily500-")
path = root / "staging.db"
assert path.is_file() and not path.is_symlink() and path.stat().st_nlink == 1
assert os.environ["DATABASE_URL"] == f"file:{path}"
assert os.environ["POLICYWATCHER_ENGINE_PUBLICATION"] == os.environ["POLICYWATCHER_ENGINE_NOTIFICATIONS"] == "0"

def load(name, expected):
    payload = (root / name).read_bytes()
    assert hashlib.sha256(payload).hexdigest() == expected
    return json.loads(payload)

catalogue = load("real-500-catalogue.json", "be0ae69e3f3dadd0bd0f5082af6ad16853821f3cf079b97e0664cb5dc0fa8074")["rows"]
contracts = load("final50-contracts.json", "5452bfb5ab7d8b58d6b74d7ac883e79776b55f8317f55ffcebcb2641f281a523")
assert len(catalogue) == len({r["id"] for r in catalogue}) == len({r["retrievalUrl"] for r in catalogue}) == 500
reviewed = {row["id"]: row for row in contracts}
assert len(reviewed) == len(contracts) == 50
connection = sqlite3.connect(path)
connection.execute("PRAGMA foreign_keys=ON")
for table in ("Policy", "EngineRun", "EngineSourceContract", "EngineArtifact", "PolicyChange"):
    assert connection.execute(f'SELECT count(*) FROM "{table}"').fetchone()[0] == 0
now_ms = time_ns() // 1_000_000
installed = {}
alternate_apple_id = "017ef20a62e6bcd83af5ce87"
with connection:
    for row in catalogue:
        cid = hashlib.sha256(row["company"].encode()).hexdigest()
        connection.execute(
            "INSERT OR IGNORE INTO Company(id,name,slug,industry,website,updatedAt) VALUES (?,?,?,'qualification','',?)",
            (cid, row["company"], cid, now_ms),
        )
        # The two Apple global privacy representations share one display URL.
        # Keep both frozen retrieval scopes without inventing a jurisdiction.
        policy_type = row["name"]
        if row["id"] == alternate_apple_id:
            assert row["url"] == row["retrievalUrl"] == "https://www.apple.com/legal/privacy/en-ww/"
            policy_type += " (HTML retrieval scope)"
        connection.execute(
            """INSERT INTO Policy(id,companyId,name,type,jurisdiction,url,retrievalUrl,currentText,currentHash,
                                  dataStatus,lastCheckDate,lastSuccessfulCheckDate,sourceMigrationPending,updatedAt)
               VALUES (?,?,?,?,'Unconfirmed',?,?,'',?,'Configured',0,0,0,?)""",
            (row["id"], cid, row["name"], policy_type, row["url"], row["retrievalUrl"], hashlib.sha256(b"").hexdigest(), now_ms),
        )
        original = reviewed.get(row["id"])
        if original is None:
            continue
        assert original["url"] == row["url"] and original["retrievalUrl"] == row["retrievalUrl"]
        contract = original["contract"]
        assert contract["sourceUrl"] == row["retrievalUrl"] and contract["completenessInventory"]
        encoded = json.dumps(contract, ensure_ascii=False, separators=(",", ":"))
        digest = hashlib.sha256(encoded.encode()).hexdigest()
        connection.execute(
            """INSERT INTO EngineSourceContract(policyId,contractJson,contractHash,reviewedBy,updatedAt)
               VALUES (?,?,?,'codex-scope-review-staging',?)""",
            (row["id"], encoded, digest, now_ms),
        )
        installed[row["id"]] = digest
    assert len(installed) == 46
    assert connection.execute("SELECT DISTINCT typeof(updatedAt) FROM Policy").fetchall() == [("integer",)]
    assert connection.execute("SELECT DISTINCT typeof(updatedAt) FROM EngineSourceContract").fetchall() == [("integer",)]
print(json.dumps({"selected": len(catalogue), "admitted": len(installed), "unreviewed": len(catalogue) - len(installed),
                  "excludedPriorContractsOutsideCohort": sorted(reviewed.keys() - installed.keys()),
                  "distinctRepresentationTypeLabel": alternate_apple_id, "contractHashes": installed}, indent=2))
