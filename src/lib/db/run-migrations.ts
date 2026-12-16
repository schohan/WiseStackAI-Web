/**
 * CLI entry point: `pnpm db:migrate`. The container image runs the same list with its `migrate`
 * command (src/runtime/main.ts).
 */

import "../load-env.js";
import { MongoClient } from "mongodb";
import { getDatabaseConfig, requireReplicaSet } from "../db-config.js";
import { assertDatabaseTarget } from "./database-target.js";
import { runMigrations } from "./migration-runner.js";
import { ALL_MIGRATIONS } from "./migrations/index.js";
async function main(): Promise<void> {
  assertDatabaseTarget(process.env, "run-migrations");
  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";

  console.log(`[run-migrations] Connecting to ${dbName} …`);

  const client = new MongoClient(config.url);

  try {
    await client.connect();
    const db = client.db(dbName);
    // Before any change: the app refuses a standalone server, so set-up stops here too.
    requireReplicaSet(await db.command({ hello: 1 }));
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
