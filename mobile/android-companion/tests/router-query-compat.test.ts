import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

// Resolve the CommonJS module from the router's own dependency tree.
const appRequire = createRequire(import.meta.url);
const routerRequire = createRequire(appRequire.resolve('expo-router/package.json'));
const query = routerRequire('query-string') as typeof import('query-string');

describe('Expo Router query parameters', () => {
  it('round-trips bilingual deep links, including repeated parameters', () => {
    const params = { topic: ['privacy', 'mobilità'], source: 'Café & API' };
    expect(query.parse(query.stringify(params, { sort: false }))).toEqual(params);
  });
});
