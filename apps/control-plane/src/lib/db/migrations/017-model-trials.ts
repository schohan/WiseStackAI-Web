import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { MODEL_MATCHERS_COLLECTION } from "../../features/model-matcher/workflows/matcher/model-matcher.schema.js";

export const migration017ModelTrials: Migration = {
  name: "model-trials",
  version: 17,
  async up(db: Db): Promise<void> {
    const names = (await db.listCollections().toArray()).map((c) => c.name);
    if (!names.includes(MODEL_MATCHERS_COLLECTION)) {
      await db.createCollection(MODEL_MATCHERS_COLLECTION);
      console.log(`[017] Created collection ${MODEL_MATCHERS_COLLECTION}`);
    }

    const col = db.collection(MODEL_MATCHERS_COLLECTION);
    await col.createIndex({ organizationId: 1, presetId: 1, createdAt: -1 });
    await col.createIndex({ organizationId: 1, status: 1, createdAt: -1 });
    console.log("[017] Ensured modelMatchers indexes");
  },
};
