import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import base from './vitest.config';

export default defineConfig({
  ...base,
  test: {
    attachmentsDir: 'test-results/web-ui',
    projects: [
      { extends: true, test: { name: 'node', include: base.test?.include } },
      {
        extends: true,
        test: {
          name: 'web-ui',
          setupFiles: ['tests/web/browserEnvironment.ts'],
          include: ['tests/web/**/*.test.tsx'],
          browser: {
            enabled: true,
            headless: true,
            viewport: { width: 1280, height: 900 },
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      thresholds: { statements: 54 },
      reporter: ['text-summary', 'json-summary', 'lcovonly'],
      reportsDirectory: 'coverage/web-source',
      include: ['src/**/*.{ts,tsx,js,jsx,mjs,cjs}'],
      exclude: ['**/*.test.*', '**/__tests__/**', '**/*.d.ts'],
    },
  },
});
