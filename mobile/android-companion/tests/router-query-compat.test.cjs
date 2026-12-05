const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { test } = require('node:test');

// Resolve the same CommonJS dependency that Expo Router calls.
const routerRequire = createRequire(require.resolve('expo-router/package.json'));
const query = routerRequire('query-string');

test('round-trips bilingual deep links, including repeated parameters', () => {
  const params = { topic: ['privacy', 'mobilità'], source: 'Café & API' };
  const decoded = query.parse(query.stringify(params, { sort: false }));
  assert.deepEqual({ ...decoded }, params);
});
