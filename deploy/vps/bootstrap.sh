#!/usr/bin/env bash
# Runs inside the bootstrap image before each release:
# check that DATABASE_URL points at this environment's database, then run
# migrations and seeds. Both track applied versions, so a second run is a no-op.
# DB_MODE=atlas (default) also requires an Atlas mongodb+srv:// URL on *.mongodb.net;
# DB_MODE=container or host accepts a plain mongodb:// URL (LAN staging).
set -euo pipefail
node --input-type=module <<'JS'
import { MongoClient } from "mongodb";

const { DATABASE_URL, DATABASE_NAME, ENVIRONMENT, SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD } = process.env;
const DB_MODE = process.env.DB_MODE || "atlas";
const fail = (message) => { console.error(`[bootstrap] ${message}`); process.exit(1); };
if (!["atlas", "container", "host"].includes(DB_MODE)) fail("DB_MODE must be atlas, container or host.");
const allowNonAtlas = DB_MODE !== "atlas";

if (!["staging", "production"].includes(ENVIRONMENT)) fail("ENVIRONMENT must be staging or production.");
const expected = `wisestack_${ENVIRONMENT}`;
if (!DATABASE_URL) fail("Set DATABASE_URL in control.env.");
if (!allowNonAtlas && !DATABASE_URL.startsWith("mongodb+srv://")) fail("DATABASE_URL must be an Atlas mongodb+srv:// URL.");
if (DATABASE_NAME && DATABASE_NAME !== expected) fail(`DATABASE_NAME must be ${expected} or unset.`);
if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) fail("Set SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD in bootstrap.env.");

const client = new MongoClient(DATABASE_URL, { serverSelectionTimeoutMS: 8000 });
if (client.options.dbName !== expected) {
  fail(`DATABASE_URL must name the database ${expected} in its path (found "${client.options.dbName}").`);
}
if (!allowNonAtlas && !client.options.srvHost?.endsWith(".mongodb.net")) fail("DATABASE_URL host is not an Atlas cluster.");
try {
  await client.db(expected).command({ ping: 1 });
} catch (error) {
  fail(`Could not reach ${expected}: ${error?.message ?? error}. Check credentials and the Atlas IP access list.`);
} finally {
  await client.close();
}
console.log(`[bootstrap] ${expected} reachable`);
JS
pnpm db:migrate
pnpm db:seed
