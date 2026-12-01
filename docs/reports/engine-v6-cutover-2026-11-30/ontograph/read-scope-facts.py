import json, sqlite3, sys
from pathlib import Path
db=sqlite3.connect(Path(sys.argv[1]).resolve().as_uri()+'?mode=ro',uri=True)
db.execute('pragma query_only=on')
db.execute('begin')
run_id='9cfcf7af-66a2-4613-9a94-0e14bd18ded3'
status,selected=db.execute('select status,selected from EngineRun where id=?',(run_id,)).fetchone()
assert status=='completed' and selected==500
seen=set()
for key,task_status,raw_input,acquisition in db.execute("""select p.policyId,p.status,p.inputJson,f.resultJson from EngineTask p left join EngineTask f on f.id=p.dependencyId and f.runId=p.runId and f.kind='fetch' where p.kind='policy' and p.runId=?""",(run_id,)):
 assert key not in seen
 seen.add(key)
 observation=json.loads(acquisition)
 assert observation['reasons']==['source_contract_missing']
 print(json.dumps({'status':task_status,'contractHash':json.loads(raw_input)['contractHash'],'observation':{k:observation[k] for k in ['artifactId','eligible','coverage'] if k in observation}}))
assert len(seen)==500
