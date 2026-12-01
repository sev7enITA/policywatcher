from base64 import b64decode
from datetime import datetime
from hashlib import sha256
from pathlib import Path
import json
import sqlite3

base = Path.cwd().resolve()
assert base.parent.name == 'engine6-private-qualification' and base.name == 'cutover-live50-links-kDkrr5AM'
db = sqlite3.connect((base/'output/engine-channels/staging.db').as_uri()+'?mode=ro',uri=True)
db.row_factory = sqlite3.Row
db.execute('PRAGMA query_only=ON')
db.execute('BEGIN')
assert db.execute("pragma quick_check").fetchone()[0] == 'ok'
assert not list(db.execute("pragma foreign_key_check"))
first = '797d534d-8efa-4a2a-a527-9592eb0441a4'
original = json.loads(Path('live50-result.json').read_text())['report']
report = json.loads(Path('live4-confirmations.json').read_text())
rows = report['report']['rows']
second = report['report']['runId']
assert second != first and report['report']['mode'] == 'observe' and report['report']['notifications'] == 'silent'
assert report['report']['status']=='completed' and report['report']['selected']==len(rows)==4
expected = {r['policyId'] for r in original['rows'] if r['outcome']=='confirmation_pending'}
assert expected == {r['policyId'] for r in rows}
def artifact(key):
    row = db.execute('select bodyJson,byteCount from EngineArtifact where id=?',(key,)).fetchone()
    body = row[0].encode()
    assert len(body)==row[1] and sha256(body).hexdigest()==key
    return json.loads(body)
def capture(run, policy):
    task = db.execute("select p.inputJson,f.resultJson from EngineTask p join EngineTask f on p.dependencyId=f.id where p.runId=? and p.kind='policy' and p.policyId=?",(run,policy)).fetchone()
    observation = json.loads(task['resultJson'])
    body = artifact(observation['artifactId'])
    binary = b64decode(artifact(body['entity']['artifactId']), validate=True)
    checksum = sha256(binary).hexdigest()
    assert checksum == body['entity']['sha256']
    assert sha256(body['document']['text'].encode()).hexdigest() == body['document']['hash']
    info = json.loads(task['inputJson'])
    return dict(at=observation['observedAt'],httpStatus=observation['httpStatus'],source=observation['source'],finalUrl=observation['finalUrl'],
        artifactId=observation['artifactId'],documentSha256=body['document']['hash'],entitySha256=checksum,
        profileHash=info['profileHash'],contractHash=info['contractHash'])

effects = report['effects']
assert all(effects[k] == 0 for k in ('changes','snapshots','invocations','outbox'))
checks=[]
for row in rows:
    first_capture = capture(first,row['policyId'])
    second_capture = capture(second,row['policyId'])
    elapsed = (datetime.fromisoformat(second_capture['at'].replace('Z', '+00:00')) - datetime.fromisoformat(first_capture['at'].replace('Z', '+00:00'))).total_seconds()
    matching_context = all(first_capture[k]==second_capture[k] for k in ('profileHash','contractHash','documentSha256','source','finalUrl'))
    eligible = matching_context and 3600 <= elapsed <= 7*86400 and first_capture['httpStatus']==second_capture['httpStatus']==200
    if row['outcome']=='observed_baseline_ready':
        assert eligible and first_capture['artifactId']!=second_capture['artifactId']
    checks.append(dict(sourceUrl=row['sourceUrl'],policyId=row['policyId'],outcome=row['outcome'],reasons=row['reasons'],elapsedSeconds=elapsed,
        matchingContext=matching_context,first=first_capture,second=second_capture))
result = dict(implementation=report['implementation'],firstRun=first,secondRun=second,verifiedConfirmations=sum(c['outcome']=='observed_baseline_ready' for c in checks),
    policies=checks,effects=effects)
Path('live4-receipt.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k!='policies'}))
