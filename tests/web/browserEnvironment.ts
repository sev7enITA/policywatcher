import { vi } from 'vitest';

// Next substitutes these public build flags when serving its browser bundle.
vi.stubGlobal('process', { env: { NODE_ENV: 'test' } });
