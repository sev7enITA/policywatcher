import { defineConfig } from 'vitest/config';
import base from './vitest.config';

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      reportsDirectory: 'coverage/web-source',
      include: ['src/**/*.{ts,tsx,js,jsx,mjs,cjs}'],
      exclude: ['**/*.test.*', '**/__tests__/**', '**/*.d.ts'],
    },
  },
});
