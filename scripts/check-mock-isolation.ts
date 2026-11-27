#!/usr/bin/env tsx
/**
 * Ensures Control Plane production source never imports from `mocks/`.
 *
 * The mock Execution Plane is a dev/test artifact and must not bleed into
 * the production app. The web stack only ever talks to the mock over HTTP
 * via EXECUTION_PLANE_URL.
 *
 * Exit codes:
 *   0 — clean
 *   1 — at least one forbidden import found
 */

import { readFile, readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";

const REPO_ROOT = new URL("..", import.meta.url).pathname;
const SRC_DIR = join(REPO_ROOT, "apps/control-plane/src");

// Match `from "...mocks/..."` and `import "...mocks/..."` (both relative and
// absolute). We deliberately check on the literal `mocks/` token; legitimate
// future strings like `chocks` or `unmock` are not affected.
const FORBIDDEN = /from\s+["'][^"']*mocks\//;
const FORBIDDEN_BARE_IMPORT = /import\s+["'][^"']*mocks\//;

async function* walk(dir: string): AsyncGenerator<string> {
  const entries = await readdir(dir);
  for (const entry of entries) {
    const full = join(dir, entry);
    const s = await stat(full);
    if (s.isDirectory()) {
      if (entry === "node_modules" || entry === "dist" || entry === ".astro") continue;
      yield* walk(full);
    } else if (
      /\.(ts|tsx|js|jsx|svelte|astro|mts|cts)$/.test(entry) &&
      !/\.(test|spec)\.[^.]+$/.test(entry)
    ) {
      yield full;
    }
  }
}

async function main(): Promise<void> {
  const violations: string[] = [];
  for await (const file of walk(SRC_DIR)) {
    const content = await readFile(file, "utf-8");
    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (FORBIDDEN.test(line) || FORBIDDEN_BARE_IMPORT.test(line)) {
        violations.push(`${relative(REPO_ROOT, file)}:${i + 1}: ${line.trim()}`);
      }
    }
  }

  if (violations.length > 0) {
    console.error("✗ Forbidden imports from `mocks/` detected in Control Plane source:\n");
    for (const v of violations) console.error("  " + v);
    console.error(
      "\nFix: the web stack must never import from mocks/. Use HTTP via EXECUTION_PLANE_URL.",
    );
    process.exit(1);
  }

  console.log("✓ Mock isolation OK (Control Plane production source does not import from mocks/)");
}

main().catch((err) => {
  console.error("✗ Unexpected error:", err);
  process.exit(2);
});
