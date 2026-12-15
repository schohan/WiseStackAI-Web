import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { QUICK_COMPARES_COLLECTION } from "../../features/quick-compare/workflows/quick-compare/quick-compare.schema.js";

export const migration017ModelTrials: Migration = {
  name: "model-trials",
  version: 17,
  async up(db: Db): Promise<void> {
    const names = (await db.listCollections().toArray()).map((c) => c.name);
    if (!names.includes(QUICK_COMPARES_COLLECTION)) {
      await db.createCollection(QUICK_COMPARES_COLLECTION);
      console.log(`[017] Created collection ${QUICK_COMPARES_COLLECTION}`);
    }

    const col = db.collection(QUICK_COMPARES_COLLECTION);
    await col.createIndex({ organizationId: 1, projectId: 1, createdAt: -1 });
    await col.createIndex({ organizationId: 1, status: 1, createdAt: -1 });
    console.log("[017] Ensured quickCompares indexes");
  },
};
