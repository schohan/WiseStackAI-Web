import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { MODEL_TRIALS_COLLECTION } from "../../modules/model-trials/model-trial.schema.js";

export const migration017ModelTrials: Migration = {
  name: "model-trials",
  version: 17,
  async up(db: Db): Promise<void> {
    const names = (await db.listCollections().toArray()).map((c) => c.name);
    if (!names.includes(MODEL_TRIALS_COLLECTION)) {
      await db.createCollection(MODEL_TRIALS_COLLECTION);
      console.log(`[017] Created collection ${MODEL_TRIALS_COLLECTION}`);
    }

    const col = db.collection(MODEL_TRIALS_COLLECTION);
    await col.createIndex({ organizationId: 1, presetId: 1, createdAt: -1 });
    await col.createIndex({ organizationId: 1, status: 1, createdAt: -1 });
    console.log("[017] Ensured modelTrials indexes");
  },
};
