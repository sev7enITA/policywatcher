import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scanEvidenceOntology, reportOntology } from 'pw-ontology-module';
const data = readFileSync(0, 'utf8').trim().split('\n');
assert.equal(data.length, 500);
for (const line of data) {
  const {status, contractHash, observation} = JSON.parse(line);
  const {checks} = scanEvidenceOntology(status, contractHash, observation);
  assert.deepEqual(checks.map(({rule, decision}) => [rule, decision]), [['source-contract','hold'],['parent-inventory','hold']]);
}
console.log(JSON.stringify({rows: data.length, sourceContractHolds: 500, parentInventoryHolds: 500, model: reportOntology.modelSha256}));
