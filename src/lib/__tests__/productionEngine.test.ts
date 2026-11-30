import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const boundary = vi.hoisted(() => ({ channel: 'public-engine', realpath: vi.fn(), stat: vi.fn() }));
vi.mock('../distribution', () => ({ get POLICYWATCHER_DISTRIBUTION_CHANNEL() { return boundary.channel; } }));
vi.mock('node:fs', async original => ({ ...await original<typeof import('node:fs')>(), realpathSync: boundary.realpath, statSync: boundary.stat }));
import { assertManagedWorkerContext, managedWorkerRequired, productionEngineAvailable, productionEngineEnabled, productionEngineWorkspaceAvailable } from '../productionEngine';

const staging = '/home/u847874844/domains/staging.policywatcher.online/engine6-private-qualification/cutover-test1/staging.db';
const production = '/home/u847874844/domains/policywatcher.online/policywatcher-data/production.db';
const archive = 'b'.repeat(64);
function configure(target: 'staging' | 'production') {
  const origin = target === 'staging' ? 'https://staging.policywatcher.online' : 'https://policywatcher.online';
  const file = target === 'production' ? production : staging;
  for (const [key, value] of Object.entries({
    NODE_ENV: 'production', APP_URL: origin, NEXT_PUBLIC_APP_URL: origin, DATABASE_URL: `file:${file}`,
    POLICYWATCHER_DEPLOYMENT_TARGET: target, POLICYWATCHER_ENGINE_V6: '1', POLICYWATCHER_HOSTED_PREVIEW: '0',
    POLICYWATCHER_ENGINE_PUBLICATION: '0', POLICYWATCHER_ENGINE_NOTIFICATIONS: '0',
    POLICYWATCHER_RELEASE_SHA256: archive, POLICYWATCHER_STAGING_VERIFIED_SHA256: archive,
  })) vi.stubEnv(key, value);
}
beforeEach(() => {
  configure('staging');
  boundary.channel = 'public-engine';
  boundary.realpath.mockReset().mockImplementation(path => path);
  boundary.stat.mockReset().mockReturnValue({ isFile: () => true, nlink: 1 });
});
afterEach(() => vi.unstubAllEnvs());

it.each(['staging', 'production'] as const)('permits the exact %s candidate and retains isolation on rollback', target => {
  configure(target);
  expect(productionEngineAvailable()).toBe(true);
  expect(assertManagedWorkerContext).not.toThrow();
  vi.stubEnv('POLICYWATCHER_ENGINE_V6', '0');
  expect(productionEngineEnabled()).toBe(false);
  expect(productionEngineWorkspaceAvailable()).toBe(true);
  expect(managedWorkerRequired()).toBe(true);
  expect(assertManagedWorkerContext).toThrow('production_engine_context_invalid');
});

it.each([
  ['DATABASE_URL', `file:${production}`],
  ['DATABASE_URL', `file:${staging}?other`],
  ['DATABASE_URL', `file:${staging.replace('cutover-test1', 'cutover-a/../cutover-test1')}`],
  ['DATABASE_URL', 'file:/home/u847874844/domains/staging.policywatcher.online/policywatcher-preview/preview.db'],
  ['POLICYWATCHER_ENGINE_PUBLICATION', 'true'], ['POLICYWATCHER_ENGINE_NOTIFICATIONS', '1'],
  ['POLICYWATCHER_HOSTED_PREVIEW', '1'], ['POLICYWATCHER_RELEASE_SHA256', 'unqualified'],
  ['APP_URL', 'https://policywatcher.online'], ['NEXT_PUBLIC_APP_URL', 'https://policywatcher.online'],
  ['POLICYWATCHER_DEPLOYMENT_TARGET', 'production'], ['NODE_ENV', 'development'],
])('rejects an invalid %s before inspecting the database', (key, value) => {
  vi.stubEnv(key, value);
  expect(assertManagedWorkerContext).toThrow();
  expect(boundary.stat).not.toHaveBeenCalled();
});

it('rejects an unverified archive on the production DB', () => {
  configure('production');
  vi.stubEnv('POLICYWATCHER_STAGING_VERIFIED_SHA256', 'd'.repeat(64));
  expect(assertManagedWorkerContext).toThrow();
  expect(boundary.stat).not.toHaveBeenCalled();
});
it('rejects missing database, symlink, hardlink and directory targets', () => {
  boundary.stat.mockImplementationOnce(() => { throw new Error('ENOENT'); });
  expect(productionEngineAvailable()).toBe(false);
  boundary.realpath.mockReturnValueOnce(production);
  expect(productionEngineAvailable()).toBe(false);
  boundary.stat.mockReturnValueOnce({ isFile: () => true, nlink: 2 });
  expect(productionEngineAvailable()).toBe(false);
  boundary.stat.mockReturnValueOnce({ isFile: () => false, nlink: 1 });
  expect(productionEngineAvailable()).toBe(false);
});
it('keeps a private archive ineligible with public flags', () => {
  boundary.channel = 'private-preview';
  expect(productionEngineEnabled()).toBe(false);
  expect(productionEngineAvailable()).toBe(false);
  expect(assertManagedWorkerContext).toThrow('hosted_preview_context_invalid');
});

it('accepts explicit public editorial mode with subscriber notifications disabled', () => {
  vi.stubEnv('POLICYWATCHER_ENGINE_PUBLICATION', '1');
  expect(productionEngineAvailable()).toBe(true);
  vi.stubEnv('POLICYWATCHER_ENGINE_NOTIFICATIONS', '1');
  expect(productionEngineAvailable()).toBe(false);
});

it('permits the existing canonical staging database on the same isolated origin', () => {
  vi.stubEnv('DATABASE_URL', 'file:/home/u847874844/domains/staging.policywatcher.online/policywatcher-staging-data/staging.db');
  expect(productionEngineAvailable()).toBe(true);
});
