"""Measure a private staging backup and verify a restore of every SQLite table."""
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
from time import monotonic

root = Path.cwd()
assert root.parent.name == "engine6-private-qualification" and root.name.startswith("cutover-daily500-strict-")
source = root / "staging.db"
target = root / "staging-restore-proof.db"
assert source.resolve() == source and source.is_file() and source.stat().st_nlink == 1
assert not target.exists()
opened = sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)
assert opened.execute("SELECT COUNT(*) FROM EngineRun WHERE status<>'completed'").fetchone()[0] == 0
target.touch(mode=0o600, exist_ok=False)
restored = sqlite3.connect(target)
began = monotonic()
opened.backup(restored)
backup_s = monotonic() - began
restored.close()
restored = sqlite3.connect(target.as_uri() + "?mode=ro", uri=True)

def table_fingerprints(database):
    schema = database.execute("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").fetchall()
    values = {}
    for name, sql in schema:
        quoted = '"' + name.replace('"', '""') + '"'
        digest = sha256((sql or "").encode())
        count = 0
        result = database.execute("SELECT * FROM " + quoted + " ORDER BY rowid")
        for row in result:
            # SQLite runtime types are part of this comparison.
            digest.update(repr(row).encode("utf8") + b"\n")
            count += 1
        values[name] = {"rows":count, "sha256":digest.hexdigest()}
    return values

def verify(database):
    assert database.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
    assert database.execute("PRAGMA foreign_key_check").fetchall() == []
    return table_fingerprints(database)

expected = verify(opened)
actual = verify(restored)
assert expected == actual
print(json.dumps({"logicalRestoreVerified":True,"sourceBytes":source.stat().st_size,"restoredBytes":target.stat().st_size,
                  "backupSeconds":backup_s,"tables":len(actual),"tableFingerprints":actual},indent=2))
