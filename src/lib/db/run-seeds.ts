/**
 * CLI entry point: `pnpm db:seed`. The container image runs the same seeds with its `migrate`
 * command (src/runtime/main.ts).
 */

import "../load-env.js";
import { MongoClient } from "mongodb";
import { getDatabaseConfig } from "../db-config.js";
import { assertDatabaseTarget } from "./database-target.js";
import { applySeeds } from "./seeds/index.js";

async function main(): Promise<void> {
  assertDatabaseTarget(process.env, "run-seeds");
  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";

  console.log(`[run-seeds] Connecting to ${dbName} …`);

  const client = new MongoClient(config.url);

  try {
    await client.connect();
    await applySeeds(client.db(dbName));
  } finally {
    await client.close();
    console.log("[run-seeds] Connection closed.");
  }
}

main().catch((err) => {
  console.error("[run-seeds] Fatal error:", err);
  process.exit(1);
});
