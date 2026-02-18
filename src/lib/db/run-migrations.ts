/**
 * CLI entry point — run with: npx tsx src/lib/db/run-migrations.ts
 *
 * This script bypasses the Astro runtime so it reads env vars from
 * process.env rather than import.meta.env.
 */

import { MongoClient } from "mongodb";
import { runMigrations } from "./migration-runner.js";
import { migration001InitSchema } from "./migrations/001-init-schema.js";

const ALL_MIGRATIONS = [migration001InitSchema];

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

  console.log(`[run-migrations] Connecting to ${dbName} …`);

  const client = new MongoClient(url);

  try {
    await client.connect();
    const db = client.db(dbName);
    await runMigrations(db, ALL_MIGRATIONS);
  } finally {
    await client.close();
    console.log("[run-migrations] Connection closed.");
  }
}

main().catch((err) => {
  console.error("[run-migrations] Fatal error:", err);
  process.exit(1);
});
