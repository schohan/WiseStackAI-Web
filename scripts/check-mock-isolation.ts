#!/usr/bin/env tsx
/**
 * Ensures Control Plane production source never imports the Execution Plane mock.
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

// Match static and dynamic imports that name the mock's repository path.
const MOCK_IMPORT = /(?:\bfrom\s+|\bimport\s*(?:\(\s*)?)["'](?:[^"']*\/)?test\/support\/execution-plane(?:\/|["'])/;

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
      if (MOCK_IMPORT.test(line)) {
        violations.push(`${relative(REPO_ROOT, file)}:${i + 1}: ${line.trim()}`);
      }
    }
  }

  if (violations.length > 0) {
    console.error("✗ Forbidden Execution Plane mock imports detected in Control Plane source:\n");
    for (const v of violations) console.error("  " + v);
    console.error(
      "\nConnect to the mock over HTTP via EXECUTION_PLANE_URL.",
    );
    process.exit(1);
  }

  console.log("✓ Execution Plane mock isolation OK");
}

main().catch((err) => {
  console.error("✗ Unexpected error:", err);
  process.exit(2);
});
