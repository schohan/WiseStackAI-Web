/**
 * CLI script to reset the superadmin password.
 *
 * Usage:
 *   SUPERADMIN_EMAIL=admin@example.com SUPERADMIN_PASSWORD=newpassword pnpm db:reset-password
 */

import { MongoClient } from "mongodb";
import { superadmin as superadminConfig } from "../config.js";
import { resetSuperadminPassword } from "./reset-superadmin-password.core.js";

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
  const email = superadminConfig.email;
  const newPassword = superadminConfig.password;

  const url = buildConnectionUrl();
  const dbName = getDatabaseName();

  console.log(`[reset-password] Connecting to ${dbName} …`);

  const client = new MongoClient(url);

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
