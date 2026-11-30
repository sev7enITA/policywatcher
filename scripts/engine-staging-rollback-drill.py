"""Run on the Hostinger staging account. Only temporary DB clones are writable."""
import base64
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import time
import tempfile
import sys
from uuid import uuid4

root = Path.cwd().resolve()
domains = Path.home() / "domains"
private = domains / "staging.policywatcher.online/engine6-private-qualification"
assert root.parent == private and root.name.startswith("cutover-")
source = domains / "policywatcher.online/policywatcher-data/production.db"
node = "/opt/alt/alt-nodejs22/root/usr/bin/node"
os.umask(0o077)


def quote(name):
    return '"' + name.replace('"', '""') + '"'


def schema(db):
    return {name: [row[1] for row in db.execute("PRAGMA table_info(" + quote(name) + ")")]
            for name, in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")}


def hashes(db, tables):
    result = {}
    for name, columns in tables.items():
        encoded = []
        for row in db.execute("SELECT " + ",".join(map(quote, columns)) + " FROM " + quote(name)):
            values = [dict(blob=base64.b64encode(v).decode()) if isinstance(v, bytes) else v for v in row]
            encoded.append(hashlib.sha256(json.dumps(values, separators=(",", ":")).encode()).digest())
        result[name] = {"rows": len(encoded), "sha256": hashlib.sha256(b"".join(sorted(encoded))).hexdigest()}
    return result


managed = sys.argv[1:] == ["--managed"]
if sys.argv[1:] and not managed:
    raise SystemExit("expected --managed or no arguments")


def initialize(initializer, clone):
    if managed:
        command = ["bash", str(initializer.parent / "prepare-database.sh")]
        directory = initializer.parent.parent
    else:
        command = [node, str(initializer)]
        directory = root
    subprocess.run(command, cwd=directory, env={**os.environ, "DATABASE_URL": "file:" + str(clone),
                   "PATH": str(Path(node).parent) + ":" + os.environ["PATH"]}, check=True, stdout=subprocess.DEVNULL)


with tempfile.TemporaryDirectory(prefix="schema-", dir=root) as tmp:
    clone = Path(tmp) / "rollback.db"
    db = sqlite3.connect(clone)
    src = sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)
    src.backup(db)
    src.close()
    db.execute("PRAGMA foreign_keys=ON")
    legacy = schema(db)
    before = hashes(db, legacy)
    candidate = root / "scripts/hostinger-init-db.mjs"
    stable = root / ("rollback-source/scripts/hostinger-init-db.mjs" if managed else "stable-init.mjs")
    ledger = "_prisma_migrations"
    original_ledger = dict(db.execute('SELECT id,checksum FROM "_prisma_migrations"')) if ledger in legacy else {}
    db.close()
    initialize(candidate, clone)
    db = sqlite3.connect(clone)
    db.execute("PRAGMA foreign_keys=ON")
    migrated = hashes(db, legacy)
    ledger_now = dict(db.execute('SELECT id,checksum FROM "_prisma_migrations"')) if ledger in legacy else {}
    ledger_preserved = all(ledger_now.get(key) == value for key,value in original_ledger.items())
    if managed and ledger in legacy:
        # The migration adds ledger entries. Hash the original rows across ALL original columns.
        db.execute("CREATE TEMP VIEW original_ledger AS SELECT * FROM main._prisma_migrations WHERE id IN (" +
                   ",".join("'" + key.replace("'", "''") + "'" for key in original_ledger) + ")")
        migrated[ledger] = hashes(db, {"original_ledger": legacy[ledger]})["original_ledger"]
    full_schema = schema(db)
    once = hashes(db, full_schema)
    db.close()
    initialize(candidate, clone)
    db = sqlite3.connect(clone)
    db.execute("PRAGMA foreign_keys=ON")
    twice = hashes(db, full_schema)
    marker = "qa-" + str(uuid4())
    now_ms = int(time.time() * 1000)
    db.execute('INSERT INTO Company(id,name,slug,industry,website,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)',
               (marker, marker, marker, "QA", "https://example.invalid", now_ms, now_ms))
    db.execute("INSERT INTO EngineRun(id,requestKey,requestedBy,createdAt) VALUES(?,?,?,?)", (marker, marker, "qa", now_ms))
    db.commit()
    written = hashes(db, full_schema)
    deployed = domains / "policywatcher.online/.builds/last-source/scripts/hostinger-init-db.mjs"
    assert stable.read_bytes() == deployed.read_bytes()
    db.close()
    initialize(stable, clone)
    db = sqlite3.connect(clone)
    rolled_back = hashes(db, full_schema)
    # Exercise the Prisma client currently shipped with Stable using its ordinary ORM API.
    orm = domains / "policywatcher.online/hbuilds/current/nodejs/node_modules/@prisma/client"
    js = """const {PrismaClient}=require(process.argv[1]);const client=new PrismaClient();
    (async()=>{await client.company.findUniqueOrThrow({where:{id:process.argv[2]}});
    await client.company.update({where:{id:process.argv[2]},data:{industry:'QA stable'}});
    await client.policy.findFirstOrThrow();await client.$disconnect()})().catch(e=>{console.error(e);process.exit(1)});"""
    subprocess.run([node, "-e", js, str(orm), marker], env={**os.environ, "DATABASE_URL": "file:" + str(clone)}, check=True)
    checked = db.execute("SELECT industry FROM Company WHERE id=?", (marker,)).fetchone()[0] == "QA stable"
    check_run = db.execute("SELECT COUNT(*) FROM EngineRun WHERE id=?", (marker,)).fetchone()[0] == 1
    integrity = db.execute("PRAGMA integrity_check").fetchall()
    fk = len(db.execute("PRAGMA foreign_key_check").fetchall())
    out = {"oldTableCount": len(legacy), "newTableCount": len(full_schema), "managedPreparation": managed, "originalMigrationLedgerPreserved":ledger_preserved, "addedMigrationLedgerRows":len(ledger_now)-len(original_ledger), "oldTableHashes": before,
           "migrationDifferences": [t for t in before if before[t] != migrated[t]],
           "idempotent": once == twice, "rollbackDifferences": [t for t in written if written[t] != rolled_back[t]],
           "rollbackTablesChecked": len(written), "stableClientReadAndWrite": checked, "engineWriteSurvived": check_run,
           "integrity": integrity, "foreignKeyErrors": fk,
           "candidateInitializer": hashlib.sha256(candidate.read_bytes()).hexdigest(),
           "stableInitializer": hashlib.sha256(stable.read_bytes()).hexdigest()}
    out["passed"] = ledger_preserved and before == migrated and once == twice and written == rolled_back and checked and check_run and integrity == [("ok",)] and fk == 0
    print(json.dumps(out, indent=2))
    db.close()
    raise SystemExit(0 if out["passed"] else 1)
