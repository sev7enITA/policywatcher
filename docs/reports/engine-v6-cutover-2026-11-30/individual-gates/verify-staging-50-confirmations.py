from base64 import b64decode
from datetime import datetime
from hashlib import sha256
from pathlib import Path
import json
import sqlite3

base = Path.cwd().resolve()
assert base.parent.name == 'engine6-private-qualification' and base.name.startswith('cutover-live50-positioned-')
db = sqlite3.connect((base/'output/engine-channels/final50.db').as_uri()+'?mode=ro',uri=True)
db.row_factory = sqlite3.Row
db.execute('PRAGMA query_only=ON')
db.execute('BEGIN')
assert db.execute("pragma quick_check").fetchone()[0] == 'ok'
assert not list(db.execute("pragma foreign_key_check"))
original_result = json.loads(Path('final50-result.json').read_text())
original = original_result['report']
first = original['runId']
contracts = {p['id']: p['contract'] for p in json.loads(Path('final50-contracts.json').read_text())}
report = json.loads(Path('final50-confirmations.json').read_text())
rows = report['report']['rows']
second = report['report']['runId']
assert second != first and report['report']['mode'] == 'observe' and report['report']['notifications'] == 'silent'
assert report['report']['status']=='completed' and report['report']['selected']==len(rows)
expected = {r['policyId'] for r in original['rows'] if r['outcome']=='confirmation_pending'}
assert len(rows) == len(expected) > 0
assert expected == {r['policyId'] for r in rows}
assert original_result['implementation'] == report['implementation']
assert original_result['contractFileSha256'] == report['contractFileSha256']
def artifact(key):
    row = db.execute('select bodyJson,byteCount from EngineArtifact where id=?',(key,)).fetchone()
    body = row[0].encode()
    assert len(body)==row[1] and sha256(body).hexdigest()==key
    return json.loads(body)
def capture(run, policy):
    task = db.execute("select p.inputJson,f.resultJson from EngineTask p join EngineTask f on p.dependencyId=f.id where p.runId=? and p.kind='policy' and p.policyId=?",(run,policy)).fetchone()
    observation = json.loads(task['resultJson'] or 'null') or {}
    info = json.loads(task['inputJson'])
    body = artifact(observation['artifactId']) if observation and observation.get('artifactId') else {}
    entity = body.get('entity')
    document = body.get('document')
    checksum = None
    if entity:
        binary = b64decode(artifact(entity['artifactId']), validate=True)
        checksum = sha256(binary).hexdigest()
        assert binary and checksum == entity['sha256']
    if document:
        assert sha256(document['text'].encode()).hexdigest() == document['hash']
    annexes = {}
    for a in body.get('attachments', []):
        binary = b64decode(a['bytesBase64'], validate=True)
        assert binary.startswith(b'%PDF-') and a['status'] == 200
        assert a['url'] not in annexes
        doc = a['document']
        assert sha256(doc['text'].encode()).hexdigest() == doc['hash']
        pages = a.get('pdfPages', [])
        annexes[a['url']] = dict(bytesSha256=sha256(binary).hexdigest(), textSha256=doc['hash'],
          issueCount=len(a['extractionIssues']), pages=len(pages),
          geometry={str(p['page']):p['geometrySha256'] for p in pages if p.get('geometrySha256')})
    return dict(at=observation.get('observedAt'),httpStatus=observation.get('httpStatus'),source=observation.get('source'),finalUrl=observation.get('finalUrl'),
        artifactId=observation.get('artifactId'),documentSha256=document['hash'] if document else None,entitySha256=checksum,
        profileHash=info.get('profileHash'),contractHash=info.get('contractHash'),
        transportFraming=(body.get('transportProof') or {}).get('framing'),
        transportDecoding=(body.get('transportProof') or {}).get('decoding'),annexes=annexes)

effects = report['effects']
assert all(effects[k] == 0 for k in ('changes','snapshots','invocations','outbox'))
checks=[]
for row in rows:
    first_capture = capture(first,row['policyId'])
    second_capture = capture(second,row['policyId'])
    def timestamp(capture):
        return datetime.fromisoformat(capture['at'].replace('Z', '+00:00'))
    elapsed = (timestamp(second_capture) - timestamp(first_capture)).total_seconds() if first_capture['at'] and second_capture['at'] else None
    matching_context = all(first_capture[k] and first_capture[k]==second_capture[k] for k in ('profileHash','contractHash','documentSha256','source','finalUrl'))
    eligible = bool(matching_context and elapsed is not None and 3600 <= elapsed <= 7*86400
        and first_capture['httpStatus']==second_capture['httpStatus']==200 and first_capture['entitySha256'] and second_capture['entitySha256'])
    if row['outcome']=='observed_baseline_ready':
        declared = contracts[row['policyId']]['completenessInventory'].get('attachments', [])
        expected = {a['url']: a['bytesSha256'] for a in declared}
        for sample in (first_capture, second_capture):
            assert {url:a['bytesSha256'] for url,a in sample['annexes'].items()} == expected
            for a in declared:
                page_plans = a.get('reviewedPdfStructure', {}).get('pages', [])
                observed = sample['annexes'][a['url']]
                assert not observed['issueCount'] and observed['pages'] == len(page_plans)
                assert observed['geometry'] == {str(p['page']):p['positioned']['geometrySha256'] for p in page_plans if 'positioned' in p}
        assert first_capture['annexes'] == second_capture['annexes']
        assert eligible and first_capture['artifactId']!=second_capture['artifactId']
        assert all(item['transportFraming']=='complete' and item['transportDecoding']=='completed' for item in (first_capture,second_capture))
    checks.append(dict(sourceUrl=row['sourceUrl'],policyId=row['policyId'],outcome=row['outcome'],reasons=row['reasons'],elapsedSeconds=elapsed,
        matchingContext=matching_context,eligible=eligible,first=first_capture,second=second_capture))
result = dict(implementation=report['implementation'],firstRun=first,secondRun=second,verifiedConfirmations=sum(c['outcome']=='observed_baseline_ready' for c in checks),
    policies=checks,effects=effects)
Path('final50-confirmation-receipt.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k!='policies'}))
