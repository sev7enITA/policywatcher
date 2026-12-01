"""Verify retained binary and per-page evidence without contacting the publisher."""
from base64 import b64decode
from hashlib import sha256
from pathlib import Path
import json
import re
import sqlite3

root = Path.cwd().resolve()
assert root.name.startswith('cutover-live50-positioned-') and root.parent.name == 'engine6-private-qualification'
db = sqlite3.connect((root / 'output/engine-channels/final50.db').as_uri()+'?mode=ro', uri=True)
db.execute('PRAGMA query_only = ON')
report = json.loads(Path('final50-result.json').read_text())['report']
rows = {r['policyId']: r for r in report['rows']}
expected = json.loads(Path('final50-contracts.json').read_text())

def fetch_artifact(key):
    if not key:
        return None
    data, size = db.execute('select bodyJson,byteCount from EngineArtifact where id = ?', (key,)).fetchone()
    encoded = data.encode()
    assert len(encoded) == size and sha256(encoded).hexdigest() == key
    return json.loads(data)

proof = []
for policy in expected:
    contract = policy['contract']['completenessInventory']
    if not contract['attachments']:
        continue
    row = rows[policy['id']]
    artifact = fetch_artifact((row['acquisition'] or {}).get('artifactId'))
    for expected_attachment in contract['attachments']:
        annex = next((a for a in (artifact or {}).get('attachments', []) if a['url'] == expected_attachment['url']), None)
        data = {} if annex is None else annex
        bytes_hash = sha256(b64decode(data['bytesBase64'], validate=True)).hexdigest() if annex else None
        pages = data.get('pdfPages', [])
        assert all(p['page'] == i and re.fullmatch('[a-f0-9]{64}', p['textSha256']) and p['chars'] >= 0
                   for i, p in enumerate(pages, 1))
        details = (row['ontology']['coverage'] or {}).get('detail', {})
        # Verify exact geometry proof only where the staged engine matched the complete annex.
        checked = [a for a in details.get('attachments', []) if a['id'] == expected_attachment['id']]
        assert len(checked) <= 1
        expected_positioned = bool(any('positioned' in p for p in expected_attachment.get('reviewedPdfStructure', {}).get('pages', [])))
        if any(p.get('geometrySha256') for p in pages) or (expected_positioned and checked and checked[0]['state'] == 'matched'):
            positioned = {p['page']:p['positioned'] for p in expected_attachment['reviewedPdfStructure']['pages'] if 'positioned' in p}
            assert {p['page'] for p in pages if 'geometrySha256' in p} == set(positioned)
            assert all(p['geometrySha256'] == positioned[p['page']]['geometrySha256']
                       and p['widgetCount'] == positioned[p['page']]['widgetCount']
                       and re.fullmatch('[a-f0-9]{64}', p['originalTextSha256'])
                       for p in pages if 'geometrySha256' in p)
        proof.append({'policyId':policy['id'],'company':policy['company'],'linkedUrl':expected_attachment['url'],
           'expectedSha256':expected_attachment['bytesSha256'],'sha256':bytes_hash,'bytesMatch':bytes_hash==expected_attachment['bytesSha256'],
           'pages':pages,'widgetCount':sum(p['widgetCount'] for p in pages),'extractionIssues':data.get('extractionIssues', []),
           'coverageReceipts':details.get('attachments', []),'policyOutcome':row['outcome']})
assert len(proof) == 5
with Path('final50-annexes.json').open('x') as out:
    json.dump({'runId':report['runId'],'annexes':proof},out,indent=2)
print(json.dumps([{k:r[k] for k in ('company','bytesMatch','widgetCount','coverageReceipts','policyOutcome')} | {'pageCount':len(r['pages'])} for r in proof]))
