import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    // Playwright owns test/e2e/. Vitest also runs the shared mock's tests.
    include: [
      'apps/control-plane/src/**/*.test.{ts,js,tsx,jsx}',
      'test/support/execution-plane/**/*.test.{ts,js}',
    ],
    exclude: ['**/node_modules/**', '**/dist/**', 'test/e2e/**'],
    globals: true,
    environment: 'node',
    setupFiles: ['./apps/control-plane/src/test/setup.ts'],
    // DB + seed tests (MongoMemoryServer, runBothSeeds) often need > 5s
    testTimeout: 15_000,
    // Each DB test file starts its own MongoMemoryServer in beforeAll. In a full parallel run,
    // starting mongod can take longer than the 10s default, which made setup hooks flaky.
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
      '@': resolve(__dirname, './apps/control-plane/src'),
      '@contracts': resolve(__dirname, './apps/control-plane/src/lib/modules/cross-service-contracts/index.ts'),
    },
  },
});

