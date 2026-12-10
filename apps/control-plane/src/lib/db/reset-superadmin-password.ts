/**
 * CLI script to reset the superadmin password.
 *
 * Usage:
 *   SUPERADMIN_EMAIL=admin@example.com SUPERADMIN_PASSWORD=newpassword pnpm db:reset-password
 */

import "../load-env.js";
import { MongoClient } from "mongodb";
import { superadmin as superadminConfig } from "../config.js";
import { getDatabaseConfig } from "../db-config.js";
import { resetSuperadminPassword } from "./reset-superadmin-password.core.js";

async function main(): Promise<void> {
  const email = superadminConfig.email;
  const newPassword = superadminConfig.password;

  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";

  console.log(`[reset-password] Connecting to ${dbName} …`);

  const client = new MongoClient(config.url);

  try {
    await client.connect();
    const db = client.db(dbName);
    await resetSuperadminPassword(db, email, newPassword);
    console.log("[reset-password] Done.");
  } finally {
    await client.close();
    console.log("[reset-password] Connection closed.");
  }
}

main().catch((err) => {
  console.error("[reset-password] Fatal error:", err);
  process.exit(1);
});
