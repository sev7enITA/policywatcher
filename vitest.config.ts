import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
  test: {
    environment: 'node',
    include: ['src/lib/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      thresholds: { statements: 60, branches: 59, functions: 72, lines: 62 },
      reporter: ['text', 'json-summary', 'lcov'],
      include: [
        'docs/reports/public-document-language-2026-11-22/baseline-inventory/inventory.mjs',
        'src/lib/adminAuth.ts',
        'src/lib/passwordVerifier.mjs',
        'src/lib/auth.ts',
        'src/lib/adminMutationBoundary.ts',
        'src/lib/documentEvidenceReconciliation.ts',
        'src/lib/encryptedBackup.ts',
        'src/lib/policyConfidence.ts',
        'src/lib/rateLimit.ts',
        'src/lib/requestBody.ts',
        'src/lib/subscriberPreferences.ts',
        'src/lib/diffParse.ts',
        'src/lib/exporters.ts',
        'src/lib/scraper.ts',
      ],
    },
  },
});
