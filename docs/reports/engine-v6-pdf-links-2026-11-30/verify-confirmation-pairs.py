"""Reconcile the same-contract confirmation pairs and independently rehash both HTTP entities."""
from base64 import b64decode
from collections import Counter
from datetime import datetime
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
import sys

root=Path.cwd().resolve()
assert root.parent.name=='engine6-private-qualification'
mode=sys.argv[1]
assert mode in ('strict','bluesky')
strict=mode=='strict'
if strict:
    assert root.name.startswith('cutover-daily500-strict-')
else:
    assert root.name.startswith('cutover-daily500-20261130-')
path=root/('staging.db' if strict else 'output/engine-channels/bluesky-reviewed.db')
assert path.resolve()==path and path.stat().st_nlink==1
db=sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)
db.row_factory=sqlite3.Row
db.execute('PRAGMA query_only=ON')
assert db.execute('PRAGMA quick_check').fetchone()[0]=='ok'
assert not db.execute('PRAGMA foreign_key_check').fetchall()
prior='6ec7d32b-dad6-41bf-a317-3cc34572b22e' if strict else 'd83bd56f-1a9e-4e2f-9bf1-081d3b983c85'
receipt=json.loads((root/('strict-second-run.json' if strict else 'bluesky-second-run.json')).read_bytes())
latest=receipt['scan']['id'] if strict else receipt['runId']
runs=db.execute('SELECT id,selected,status,mode,notificationMode,channelMetadataJson FROM EngineRun').fetchall()
by_id={row['id']:dict(row) for row in runs}
assert set(by_id)=={prior,latest}
assert all(r['mode']=='observe' and r['notificationMode']=='silent' for r in runs)
assert by_id[prior]['status']=='completed'
implementation_hash=json.loads(by_id[prior]['channelMetadataJson'])['implementationHash']
assert implementation_hash==json.loads(by_id[latest]['channelMetadataJson'])['implementationHash']
assert implementation_hash==('a02d1bc41472f3410816afe11653f7dbf519f26e628983573cc9472f91fd4042' if strict
    else 'af229ce02561477213444cb43ca95cb6653c1e8d287a658469a14cfde235e358')

def artifact(key):
    row=db.execute('SELECT bodyJson,byteCount FROM EngineArtifact WHERE id=?',(key,)).fetchone()
    payload=row['bodyJson'].encode()
    assert len(payload)==row['byteCount'] and sha256(payload).hexdigest()==key
    return json.loads(payload)

def observations(run):
    r=db.execute("""SELECT p.policyId,p.inputJson,p.resultJson,p.status,p.lastError,f.resultJson AS fetch FROM EngineTask p
        JOIN EngineTask f ON f.id=p.dependencyId WHERE p.kind='policy' AND p.runId=?""",(run,))
    return {x['policyId']:{'input':json.loads(x['inputJson']),'result':json.loads(x['resultJson'] or '{}'),
                            'status':x['status'],'error':x['lastError'],'fetch':json.loads(x['fetch'] or '{}')} for x in r}

def entity(observation):
    if not observation.get('artifactId'):
        return None
    body=artifact(observation['artifactId'])
    pointer=body.get('entity')
    if not pointer:
        return None
    raw=b64decode(artifact(pointer['artifactId']),validate=True)
    extracted=body['document']['text']
    assert sha256(raw).hexdigest()==pointer['sha256'] and sha256(extracted.encode()).hexdigest()==body['document']['hash']
    proof=observation.get('transportProof',{})
    full=(observation['httpStatus']==200 and not observation['notModified'] and proof['scope']=='origin_response'
        and proof['framing']=='complete' and proof['streamEnd']=='observed' and proof['lengthCheck'] in ('matched','not_declared'))
    annexes=[]
    for item in body.get('attachments',[]):
        annex_raw=b64decode(item['bytesBase64'],validate=True)
        annexes.append([item['url'],sha256(annex_raw).hexdigest(),item['document']['hash']])
    return {'bytesSha256':pointer['sha256'],'textSha256':body['document']['hash'],'verifiedHttp200':full,
            'annexHashes':annexes}

before=observations(prior)
after=observations(latest)
expected={i for i,r in before.items() if r['result'].get('outcome')=='confirmation_pending'}
assert set(after)==expected and len(expected)==by_id[latest]['selected']==(46 if strict else 2)
rows=[]
for identity,new in after.items():
    previous=before[identity]
    old_fetch=previous['fetch']
    new_fetch=new['fetch']
    old_entity=entity(old_fetch)
    new_entity=entity(new_fetch)
    assert old_entity and old_entity['verifiedHttp200']
    output={'policyId':identity,'sourceUrl':previous['input']['sourceUrl'],'status':new['status'],
            'outcome':new['result'].get('outcome'),'reasons':new['result'].get('reasons',[]),'error':new['error'],
            'firstObservedAt':old_fetch.get('observedAt'),'secondObservedAt':new_fetch.get('observedAt'),
            'first':old_entity,'second':new_entity}
    if output['outcome']=='observed_baseline_ready':
        diff=(datetime.fromisoformat(new_fetch['observedAt'].replace('Z','+00:00'))-datetime.fromisoformat(old_fetch['observedAt'].replace('Z','+00:00'))).total_seconds()
        assert diff>=3600 and old_entity['textSha256']==new_entity['textSha256'] and new_entity['verifiedHttp200']
        assert old_entity['annexHashes']==new_entity['annexHashes']
        for name in ('sourceUrl','scopeHash','profileHash','contractHash','contract'):
            assert previous['input'][name]==new['input'][name]
        assert new_fetch['source']==old_fetch['source'] and new_fetch['finalUrl']==old_fetch['finalUrl']
        output['separationSec']=diff
    rows.append(output)
effects={t:db.execute(f'SELECT count(*) FROM {t}').fetchone()[0] for t in ('EngineOutbox','PolicyChange','PolicySnapshot','AiModelInvocation')}
assert not any(effects.values())
gaps=[r['separationSec'] for r in rows if 'separationSec' in r]
print(json.dumps({'firstRunId':prior,'secondRunId':latest,'status':by_id[latest]['status'],'priorImplementation':implementation_hash,'confirmed':len(gaps),
                  'selected':len(rows),'outcomes':dict(Counter(r['outcome'] or r['status'] for r in rows)),
                  'minGapSec':min(gaps) if gaps else None,'maxGapSec':max(gaps) if gaps else None,
                  'effects':effects,'addedQualificationDays':0,'policies':rows},indent=2,ensure_ascii=False))
