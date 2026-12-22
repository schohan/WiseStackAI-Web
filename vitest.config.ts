import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    // Playwright owns test/e2e/.
    include: ['src/**/*.test.{ts,js,tsx,jsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', 'test/e2e/**'],
    globals: true,
    environment: 'node',
    // Tests must not write into a developer's log files, whatever .env says.
    env: { LOG_SINK: 'stdout', LOG_LEVEL: 'error' },
    setupFiles: ['./src/test/setup.ts'],
    // One in-memory replica set for the whole run; each file uses a database of its own on it.
    globalSetup: ['./src/test/global-mongo.ts'],
    // DB + seed tests (runBothSeeds) often need > 5s
    testTimeout: 15_000,
    // Setup hooks that seed a database can take longer than the 10s default in a full parallel run.
    hookTimeout: 60_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'dist/',
        '**/*.config.{ts,js,mjs}',
        '**/src/test/**',
        'test/e2e/**',
        '**/*.test.{ts,js}',
        '**/*.spec.{ts,js}',
      ],
    },
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
});

