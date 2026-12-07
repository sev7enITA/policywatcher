import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import base from './vitest.config';
import cronRehearsal from './evals/scraping/cron.vitest.config';

export default defineConfig({
  ...base,
  test: {
    attachmentsDir: 'test-results/web-ui',
    projects: [
      { extends: true, test: { name: 'node', include: base.test?.include } },
      { extends: true, test: { ...cronRehearsal.test, name: 'cron-rehearsal' } },
      {
        extends: true,
        test: {
          name: 'web-ui',
          setupFiles: ['tests/web/browserEnvironment.ts'],
          globalSetup: ['tests/web/webhookFixture.ts', 'tests/web/eventFeedFixture.ts'],
          include: ['tests/web/**/*.test.tsx'],
          browser: {
            enabled: true,
            headless: true,
            screenshotDirectory: 'test-results/web-ui/screenshots',
            viewport: { width: 1280, height: 900 },
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      thresholds: { statements: 63 },
      reporter: ['text-summary', 'json-summary', 'lcovonly'],
      reportsDirectory: 'coverage/web-source',
      include: ['src/**/*.{ts,tsx,js,jsx,mjs,cjs}', 'shared/**/*.ts', 'next.config.ts',
        'scripts/engine-worker.ts', 'scripts/gate-document-evidence-activation.ts'],
      exclude: ['**/*.test.*', '**/__tests__/**', '**/*.d.ts'],
    },
  },
});
