import type { Db } from "mongodb";

const MIGRATIONS_COLLECTION = "_migrations";

export interface Migration {
  name: string;
  version: number;
  up: (db: Db) => Promise<void>;
}

interface MigrationRecord {
  name: string;
  version: number;
  appliedAt: Date;
}

async function getAppliedVersions(db: Db): Promise<Set<number>> {
  const records = await db
    .collection<MigrationRecord>(MIGRATIONS_COLLECTION)
    .find({}, { projection: { version: 1 } })
    .toArray();

  return new Set(records.map((r) => r.version));
}

async function recordMigration(db: Db, migration: Migration): Promise<void> {
  await db.collection<MigrationRecord>(MIGRATIONS_COLLECTION).insertOne({
    name: migration.name,
    version: migration.version,
    appliedAt: new Date(),
  });
}

export async function runMigrations(
  db: Db,
  migrations: Migration[],
): Promise<void> {
  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  const applied = await getAppliedVersions(db);

  const pending = sorted.filter((m) => !applied.has(m.version));

  if (pending.length === 0) {
    console.log("[migrations] All migrations already applied — nothing to do.");
    return;
  }

  console.log(
    `[migrations] ${pending.length} pending migration(s) to apply …`,
  );

  for (const migration of pending) {
    console.log(
      `[migrations] Running ${migration.version} — ${migration.name}`,
    );
    await migration.up(db);
    await recordMigration(db, migration);
    console.log(`[migrations] Completed ${migration.version}.`);
  }

  console.log("[migrations] All migrations applied successfully.");
}
