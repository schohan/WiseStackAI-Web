#!/usr/bin/env tsx
/**
 * Verifies that contracts/*.schema.json have not drifted from the committed
 * checksum manifest in contracts/.checksums.txt.
 *
 * Output format mirrors `shasum -a 256` so the same manifest can be consumed
 * by Python CI on the wisestackai-api side.
 *
 * Exit codes:
 *   0 — all schemas match
 *   1 — drift detected (prints diff)
 *   2 — manifest missing or unreadable
 */

import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";

const REPO_ROOT = new URL("..", import.meta.url).pathname;
const CONTRACTS_DIR = join(REPO_ROOT, "contracts");
const MANIFEST_PATH = join(CONTRACTS_DIR, ".checksums.txt");

async function sha256(path: string): Promise<string> {
  const buf = await readFile(path);
  return createHash("sha256").update(buf).digest("hex");
}

async function listSchemaFiles(): Promise<string[]> {
  const entries = await readdir(CONTRACTS_DIR);
  return entries
    .filter((name) => name.endsWith(".schema.json"))
    .map((name) => join(CONTRACTS_DIR, name))
    .sort();
}

interface ManifestEntry {
  hash: string;
  relPath: string;
}

function parseManifestLine(line: string): ManifestEntry | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  // shasum -a 256 format: "<64-hex>  <path>"
  const match = trimmed.match(/^([a-f0-9]{64})\s+(.+)$/i);
  if (!match) return null;
  return { hash: match[1], relPath: match[2] };
}

async function readManifest(): Promise<Map<string, string>> {
  let raw: string;
  try {
    raw = await readFile(MANIFEST_PATH, "utf-8");
  } catch (err) {
    console.error(`✗ Cannot read manifest at ${MANIFEST_PATH}: ${(err as Error).message}`);
    process.exit(2);
  }
  const map = new Map<string, string>();
  for (const line of raw.split("\n")) {
    const entry = parseManifestLine(line);
    if (entry) map.set(entry.relPath, entry.hash);
  }
  return map;
}

async function main(): Promise<void> {
  const manifest = await readManifest();
  const files = await listSchemaFiles();

  const actual = new Map<string, string>();
  for (const file of files) {
    const rel = relative(REPO_ROOT, file);
    actual.set(rel, await sha256(file));
  }

  const drifts: string[] = [];

  for (const [rel, expected] of manifest) {
    const got = actual.get(rel);
    if (got === undefined) {
      drifts.push(`MISSING   ${rel} (in manifest but not on disk)`);
    } else if (got !== expected) {
      drifts.push(`MODIFIED  ${rel}\n          expected ${expected}\n          actual   ${got}`);
    }
  }

  for (const rel of actual.keys()) {
    if (!manifest.has(rel)) {
      drifts.push(`NEW       ${rel} (on disk but not in manifest)`);
    }
  }

  if (drifts.length > 0) {
    console.error("✗ contracts/.checksums.txt drift detected:\n");
    for (const d of drifts) console.error("  " + d);
    console.error(`\nFix: regenerate manifest with:\n  shasum -a 256 contracts/*.schema.json | sort > contracts/.checksums.txt`);
    process.exit(1);
  }

  console.log(`✓ Contracts checksum OK (${actual.size} schemas)`);
}

main().catch((err) => {
  console.error("✗ Unexpected error:", err);
  process.exit(2);
});
