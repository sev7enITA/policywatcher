// The suites cover disjoint production JS/TS roots. Sum counts before rounding.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const inventories = [
  ['Web, shared modules and worker entry points', 'coverage/web-source/coverage-summary.json'],
  ['Startup, database provisioning and native build plugin', 'coverage/bootstrap/coverage-summary.json'],
  ['Android companion JS/TS', 'mobile/android-companion/coverage/coverage-summary.json'],
  ['Browser extension, renderer and VPS agent', 'coverage/runtimes/coverage-summary.json'],
];
let total = 0;
let covered = 0;
const table = ['| Scope | Covered statements | Total statements | Coverage |', '| --- | ---: | ---: | ---: |'];
function row(scope, count, size) {
  return `| ${scope} | ${count} | ${size} | ${(100 * count / size).toFixed(2)}% |`;
}
for (const [scope, path] of inventories) {
  const statements = JSON.parse(readFileSync(path, 'utf8')).total.statements;
  assert.ok(Number.isSafeInteger(statements.total) && statements.total > 0, 'Invalid statement total in ' + path);
  assert.ok(Number.isSafeInteger(statements.covered) && statements.covered >= 0 && statements.covered <= statements.total,
    'Invalid covered count in ' + path);
  table.push(row(scope, statements.covered, statements.total));
  total += statements.total;
  covered += statements.covered;
}
const gap = Math.max(0, Math.ceil(total * 4 / 5) - covered);
table.push(row('Combined JS/TS inventory', covered, total), '',
  `Additional covered statements needed for 80% with this inventory: ${gap}.`,
  'Swift simulator region and line coverage are in the separate safari-native-coverage artifact. Release-engineering tools are outside this application inventory.');
console.log(table.join('\n'));
if (process.argv.includes('--require-80') && gap > 0) process.exitCode = 1;
