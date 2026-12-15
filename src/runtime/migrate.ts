import { MongoClient } from "mongodb";
import { getDatabaseConfig } from "../lib/db-config";
import { runMigrations } from "../lib/db/migration-runner";
import { ALL_MIGRATIONS } from "../lib/db/migrations";
import { applySeeds } from "../lib/db/seeds";
import { isDeployEnv, normalizeNodeEnv } from "../lib/shared/node-env";

/**
 * Guards against migrating the wrong database. Applies when ENVIRONMENT is staging or production
 * (set by the deploy tooling; "stage" / "prod" count too): the database must be
 * `wisestack_<canonical>`, named in the URL's path, and with DB_MODE=atlas (the default) an Atlas
 * `mongodb+srv://…mongodb.net` URL. Returns the problems found; empty means go ahead.
 */
export function databaseTargetProblems(env: NodeJS.ProcessEnv): string[] {
  if (!isDeployEnv(env.ENVIRONMENT)) return [];
  const environment = normalizeNodeEnv(env.ENVIRONMENT); // staging | production
  const problems: string[] = [];
  const expected = `wisestack_${environment}`;
  const mode = env.DB_MODE || "atlas";
  if (!["atlas", "container", "host"].includes(mode)) problems.push("DB_MODE must be atlas, container or host.");
  const url = env.DATABASE_URL ?? "";
  if (!url) return [...problems, "Set DATABASE_URL."];
  if (env.DATABASE_NAME && env.DATABASE_NAME !== expected) {
    problems.push(`DATABASE_NAME must be ${expected} or unset.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [...problems, "DATABASE_URL is not a valid URL."];
  }
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (dbName !== expected) {
    problems.push(`DATABASE_URL must name the database ${expected} in its path (found "${dbName}").`);
  }
  if (mode === "atlas") {
    if (parsed.protocol !== "mongodb+srv:") problems.push("DATABASE_URL must be an Atlas mongodb+srv:// URL (DB_MODE=atlas).");
    else if (!parsed.hostname.endsWith(".mongodb.net")) problems.push("DATABASE_URL host is not an Atlas cluster (*.mongodb.net).");
  }
  return problems;
}

/** The `migrate` command: check the target, then apply migrations and seeds. Both are no-ops when current. */
export async function migrate(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const problems = databaseTargetProblems(env);
  if (problems.length) throw new Error(`[migrate] ${problems.join(" ")}`);

  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";
  const client = new MongoClient(config.url, { serverSelectionTimeoutMS: 8000 });
  try {
    try {
      await client.db(dbName).command({ ping: 1 });
    } catch (error) {
      throw new Error(
        `[migrate] Could not reach ${dbName}: ${error instanceof Error ? error.message : String(error)}. ` +
          "Check the credentials and the database's IP access list.",
      );
    }
    console.log(`[migrate] ${dbName} reachable`);
    const db = client.db(dbName);
    await runMigrations(db, ALL_MIGRATIONS);
    await applySeeds(db);
    console.log("[migrate] done");
  } finally {
    await client.close();
  }
}
