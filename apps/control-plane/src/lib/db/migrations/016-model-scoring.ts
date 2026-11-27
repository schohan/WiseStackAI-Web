import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { INFERENCE_MODELS_COLLECTION } from "../../features/model-registry/workflows/catalog/inference-model.schema.js";

export const migration016ModelScoring: Migration = {
  name: "model-scoring-indexes",
  version: 16,
  async up(db: Db): Promise<void> {
    const names = (await db.listCollections().toArray()).map((c) => c.name);
    if (!names.includes(INFERENCE_MODELS_COLLECTION)) {
      await db.createCollection(INFERENCE_MODELS_COLLECTION);
      console.log(`[016] Created collection ${INFERENCE_MODELS_COLLECTION}`);
    }

    const col = db.collection(INFERENCE_MODELS_COLLECTION);
    await col.createIndex({ "scoring.finalScore": -1 });
    await col.createIndex({ "scoring.manualBoost": -1 });
    await col.createIndex({ status: 1, "scoring.finalScore": -1 });
    console.log("[016] Ensured inference model scoring indexes");
  },
};
