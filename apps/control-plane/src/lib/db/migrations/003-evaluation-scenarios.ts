import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";

async function ensureCollection(db: Db, name: string): Promise<void> {
  try {
    await db.createCollection(name);
    console.log(`  ✓ Created collection: ${name}`);
  } catch (err: unknown) {
    if (isMongoError(err) && err.codeName === "NamespaceExists") {
      console.log(`  – Collection already exists: ${name}`);
      return;
    }
    throw err;
  }
}

async function ensureIndex(
  db: Db,
  collection: string,
  spec: Record<string, 1 | -1 | "text">,
  options: { unique?: boolean; name?: string } = {},
): Promise<void> {
  try {
    const indexName = await db.collection(collection).createIndex(spec, options);
    console.log(`  ✓ Created index ${indexName} on ${collection}`);
  } catch (err: unknown) {
    if (
      isMongoError(err) &&
      (err.code === 85 || err.code === 86 || err.codeName === "IndexOptionsConflict")
    ) {
      const label = options.name ?? JSON.stringify(spec);
      console.log(`  – Index already exists on ${collection}: ${label}`);
      return;
    }
    throw err;
  }
}

function isMongoError(
  err: unknown,
): err is { code?: number; codeName?: string; message: string } {
  return err instanceof Error && ("code" in err || "codeName" in err);
}

export const migration003EvaluationScenarios: Migration = {
  name: "evaluation-scenarios",
  version: 3,
  async up(db: Db): Promise<void> {
    await ensureCollection(db, "evaluationScenarios");
    await ensureIndex(db, "evaluationScenarios", { id: 1 }, { unique: true });
    await ensureIndex(db, "evaluationScenarios", { category: 1 });
    await ensureIndex(
      db,
      "evaluationScenarios",
      { title: "text", description: "text", category: "text" },
      { name: "evaluationScenarios_text" },
    );
  },
};
