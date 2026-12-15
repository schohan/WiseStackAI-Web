/**
 * Builds the process entry point (`ROLE=web|worker|all`) to dist/runtime/main.mjs. It uses
 * Vite, like the Astro build, so worker code may use what server code uses (`import.meta.glob`,
 * `?inline`). Packages stay external and load from node_modules at run time.
 */
export default {
  root: import.meta.dirname,
  logLevel: "warn",
  // The web build serves public/; the process entry needs none of it.
  publicDir: false,
  // Settings come from the environment at run time; a local .env must not be baked into the build.
  envDir: false,
  build: {
    ssr: "src/runtime/main.ts",
    outDir: "dist/runtime",
    emptyOutDir: true,
    target: "node22",
    minify: false,
    rollupOptions: {
      output: { format: "es", entryFileNames: "main.mjs", inlineDynamicImports: true },
    },
  },
};
