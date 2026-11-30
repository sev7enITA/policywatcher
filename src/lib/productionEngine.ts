import { realpathSync, statSync } from 'node:fs';
import { POLICYWATCHER_DISTRIBUTION_CHANNEL } from './distribution';
import { assertHostedPreviewContext, isHostedPreview } from './hostedPreview';

const destinations = {
  staging: {
    origin: 'https://staging.policywatcher.online',
    database: /^file:(\/home\/u847874844\/domains\/staging\.policywatcher\.online\/(?:policywatcher-staging-data|engine6-private-qualification\/cutover-[a-zA-Z0-9_-]{1,80})\/staging\.db)$/,
  },
  production: {
    origin: 'https://policywatcher.online',
    database: /^file:(\/home\/u847874844\/domains\/policywatcher\.online\/policywatcher-data\/production\.db)$/,
  },
} as const;

export function productionEngineDistribution(): boolean {
  return POLICYWATCHER_DISTRIBUTION_CHANNEL === 'public-engine';
}

export function productionEngineEnabled(): boolean {
  return productionEngineDistribution() && process.env.POLICYWATCHER_ENGINE_V6 === '1';
}

export function productionEngineWorkspaceAvailable(): boolean {
  const target = process.env.POLICYWATCHER_DEPLOYMENT_TARGET;
  if (!productionEngineDistribution() || process.env.NODE_ENV !== 'production'
      || (target !== 'staging' && target !== 'production')
      || process.env.POLICYWATCHER_HOSTED_PREVIEW !== '0'
      || !['0', '1'].includes(process.env.POLICYWATCHER_ENGINE_PUBLICATION || '')
      || process.env.POLICYWATCHER_ENGINE_NOTIFICATIONS !== '0') return false;
  const destination = destinations[target];
  const url = process.env.DATABASE_URL || '';
  const database = destination.database.exec(url)?.[1];
  if (!database || url !== `file:${database}` || process.env.APP_URL !== destination.origin
      || process.env.NEXT_PUBLIC_APP_URL !== destination.origin) return false;
  const archiveHash = process.env.POLICYWATCHER_RELEASE_SHA256 || '';
  if (!/^[a-f0-9]{64}$/.test(archiveHash)
      || (target === 'production' && process.env.POLICYWATCHER_STAGING_VERIFIED_SHA256 !== archiveHash)) return false;
  try {
    const information = statSync(/* turbopackIgnore: true */ database);
    return information.isFile() && information.nlink === 1 && realpathSync(/* turbopackIgnore: true */ database) === database;
  } catch { return false; }
}

export function productionEngineAvailable(): boolean {
  return productionEngineEnabled() && productionEngineWorkspaceAvailable();
}

// Even a disabled public candidate must not open the standalone CLI path.
export function managedWorkerRequired(): boolean {
  return isHostedPreview() || POLICYWATCHER_DISTRIBUTION_CHANNEL === 'public-engine';
}

export function assertManagedWorkerContext(): void {
  if (POLICYWATCHER_DISTRIBUTION_CHANNEL === 'public-engine') {
    if (!productionEngineAvailable()) throw new Error('production_engine_context_invalid');
  } else {
    assertHostedPreviewContext();
  }
}
