// @ts-check
import { defineConfig } from 'astro/config';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import svelte from '@astrojs/svelte';
import node from '@astrojs/node';

// The control plane's settings live beside this file: apps/control-plane/.env.
// scripts/dev-test points DOTENV_CONFIG_PATH at a test file instead.
const appDir = fileURLToPath(new URL('./', import.meta.url));
config({
  path: process.env.DOTENV_CONFIG_PATH || fileURLToPath(new URL('./.env', import.meta.url)),
  quiet: true,
});

// https://astro.build/config
export default defineConfig({
  output: 'static',
  adapter: node({ mode: 'standalone' }),

  vite: {
    envDir: appDir,
    plugins: [tailwindcss()]
  },

  integrations: [svelte()],
});
