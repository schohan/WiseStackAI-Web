/**
 * CLI entry point — run with: npx tsx src/lib/db/run-seeds.ts
 *
 * This script bypasses the Astro runtime so it reads env vars from
 * process.env rather than import.meta.env.
 */

import { MongoClient } from "mongodb";
import { seed001Rbac, type Seed } from "./seeds/001-rbac.js";
import { seed002Superadmin } from "./seeds/002-superadmin.js";
import { seed003SystemConfig } from "./seeds/003-system-config.js";
import { seed004BillingTiers } from "./seeds/004-billing-tiers.js";
import { seed005ModelRegistry } from "./seeds/005-model-registry.js";
import { seed006SuperadminDefaultOrg } from "./seeds/006-superadmin-default-org.js";

const SEEDS_COLLECTION = "_seeds";

const ALL_SEEDS: Seed[] = [
  seed001Rbac,
  seed002Superadmin,
  seed003SystemConfig,
  seed004BillingTiers,
  seed005ModelRegistry,
  seed006SuperadminDefaultOrg,
];

function buildConnectionUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const host = process.env.DATABASE_HOST ?? "localhost";
  const port = process.env.DATABASE_PORT ?? "27017";
  const database = process.env.DATABASE_NAME ?? "wisestackai";
  const user = process.env.DATABASE_USER ?? "";
  const password = process.env.DATABASE_PASSWORD ?? "";

  if (user && password) {
    return `mongodb://${user}:${password}@${host}:${port}/${database}`;
  }
  return `mongodb://${host}:${port}/${database}`;
}

function getDatabaseName(): string {
  if (process.env.DATABASE_URL) {
    try {
      const pathname = new URL(process.env.DATABASE_URL).pathname.slice(1);
      if (pathname) return pathname;
    } catch {
      // fall through
    }
  }
  return process.env.DATABASE_NAME ?? "wisestackai";
}

async function main(): Promise<void> {
  const url = buildConnectionUrl();
  const dbName = getDatabaseName();

  console.log(`[run-seeds] Connecting to ${dbName} …`);

  const client = new MongoClient(url);

  try {
    await client.connect();
    const db = client.db(dbName);

    const seedsCol = db.collection(SEEDS_COLLECTION);
    const applied = await seedsCol
      .find({}, { projection: { version: 1 } })
      .toArray();
    const appliedVersions = new Set(applied.map((r) => r.version));

    const sorted = [...ALL_SEEDS].sort((a, b) => a.version - b.version);
    const pending = sorted.filter((s) => !appliedVersions.has(s.version));

    if (pending.length === 0) {
      console.log("[run-seeds] All seeds already applied — nothing to do.");
      return;
    }

    console.log(`[run-seeds] ${pending.length} pending seed(s) to apply …`);

    for (const seed of pending) {
      console.log(`[run-seeds] Running ${seed.version} — ${seed.name}`);
      await seed.run(db);
      await seedsCol.insertOne({
        name: seed.name,
        version: seed.version,
        appliedAt: new Date(),
      });
      console.log(`[run-seeds] Completed ${seed.version}.`);
    }

    console.log("[run-seeds] All seeds applied successfully.");
  } finally {
    await client.close();
    console.log("[run-seeds] Connection closed.");
  }
}

main().catch((err) => {
  console.error("[run-seeds] Fatal error:", err);
  process.exit(1);
});
