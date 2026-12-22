// @ts-check
import { defineConfig } from 'astro/config';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import svelte from '@astrojs/svelte';
import node from '@astrojs/node';

// The app's settings live beside this file: .env at the repository root.
// scripts/dev-test and scripts/dev-e2e point DOTENV_CONFIG_PATH at a test file instead.
const appDir = fileURLToPath(new URL('./', import.meta.url));
config({
  path: process.env.DOTENV_CONFIG_PATH || fileURLToPath(new URL('./.env', import.meta.url)),
  quiet: true,
});

/**
 * Keeps the dev server's bundled dependencies to itself. `astro build`, and the short-lived content
 * sync server that build, sync and dev restarts all start (`noDiscovery`), bundle them with other
 * settings. Sharing the default folder, they overwrite files a dev server is serving, so pages load
 * two copies of Svelte and islands fail to hydrate ("lifecycle_outside_component").
 * @type {import('vite').Plugin}
 */
const separateBuildCache = {
  name: 'separate-build-cache',
  config: ({ optimizeDeps }, { command }) =>
    command === 'build' || optimizeDeps?.noDiscovery
      ? { cacheDir: 'node_modules/.vite-build' }
      : undefined,
};

// https://astro.build/config
export default defineConfig({
  output: 'static',
  adapter: node({ mode: 'standalone' }),

  vite: {
    envDir: appDir,
    plugins: [tailwindcss(), separateBuildCache],
    // The dev server writes its own log files here.
    server: { watch: { ignored: ['**/logs/**'] } },
    // Islands import these, but Vite's startup scan misses them. Found later,
    // Vite re-bundles mid-session and serves the old imports as 504
    // "Outdated Optimize Dep", so islands fail to hydrate (e.g. the login
    // button stays disabled). Bundling them at startup avoids that.
    optimizeDeps: {
      include: ['better-auth/client', 'zod'],
    },
  },

  integrations: [svelte()],
});
