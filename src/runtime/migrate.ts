import { MongoClient } from "mongodb";
import { getDatabaseConfig, requireReplicaSet } from "../lib/db-config";
import { runMigrations } from "../lib/db/migration-runner";
import { ALL_MIGRATIONS } from "../lib/db/migrations";
import { applySeeds } from "../lib/db/seeds";
import { databaseTargetProblems } from "../lib/db/database-target";

export { databaseTargetProblems };

/** The `migrate` command: check the target, then apply migrations and seeds. Both are no-ops when current. */
export async function migrate(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const problems = databaseTargetProblems(env);
  if (problems.length) throw new Error(`[migrate] ${problems.join(" ")}`);

  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";
  const client = new MongoClient(config.url, { serverSelectionTimeoutMS: 8000 });
  try {
    let hello: { setName?: unknown; msg?: unknown };
    try {
      hello = await client.db(dbName).command({ hello: 1 });
    } catch (error) {
      throw new Error(
        `[migrate] Could not reach ${dbName}: ${error instanceof Error ? error.message : String(error)}. ` +
          "Check the credentials and the database's IP access list.",
      );
    }
    // Before any change: the app refuses a standalone server, so a deploy onto one stops here.
    requireReplicaSet(hello);
    console.log(`[migrate] ${dbName} reachable (replica set)`);
    const db = client.db(dbName);
    await runMigrations(db, ALL_MIGRATIONS);
    await applySeeds(db);
    console.log("[migrate] done");
  } finally {
    await client.close();
  }
}
