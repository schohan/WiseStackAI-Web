import type { Db } from "mongodb";
import { STAGED_MODELS_COLLECTION } from "../../features/model-registry/workflows/catalog/model-registry.schema.js";
import type { Migration } from "../migration-runner.js";

const LEGACY_MODELS_COLLECTION = "models";

export const migration010RenameModelsToStagedModels: Migration = {
  name: "rename-models-to-staged-models",
  version: 10,
  async up(db: Db): Promise<void> {
    const names = new Set(
      (await db.listCollections().toArray()).map((c) => c.name),
    );

    if (names.has(LEGACY_MODELS_COLLECTION) && !names.has(STAGED_MODELS_COLLECTION)) {
      await db.collection(LEGACY_MODELS_COLLECTION).rename(STAGED_MODELS_COLLECTION);
      console.log(
        `[010] Renamed collection ${LEGACY_MODELS_COLLECTION} → ${STAGED_MODELS_COLLECTION}`,
      );
      return;
    }

    if (names.has(STAGED_MODELS_COLLECTION)) {
      console.log(`[010] Collection ${STAGED_MODELS_COLLECTION} already exists — skip rename`);
      return;
    }

    await db.createCollection(STAGED_MODELS_COLLECTION);
    console.log(`[010] Created empty collection ${STAGED_MODELS_COLLECTION}`);
  },
};
