import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    // Only run unit tests under src/ — e2e tests live in test/e2e/ and use Playwright (pnpm test:e2e)
    include: ['src/**/*.test.{ts,js,tsx,jsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', 'test/**'],
    globals: true,
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    // DB + seed tests (MongoMemoryServer, runBothSeeds) often need > 5s
    testTimeout: 15_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'dist/',
        '**/*.config.{ts,js,mjs}',
        '**/test/**',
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

