import type { Db } from "mongodb";
import { REGISTRY_REFRESH_OUTCOMES_COLLECTION } from "../../features/model-ingestion/workflows/job-management/registry-refresh-outcome.schema.js";

export const migration019RegistryRefreshOutcomes: import("../migration-runner.js").Migration = {
  name: "registry-refresh-outcomes",
  version: 19,
  async up(db: Db): Promise<void> {
    const names = (await db.listCollections().toArray()).map((c) => c.name);
    if (!names.includes(REGISTRY_REFRESH_OUTCOMES_COLLECTION)) {
      await db.createCollection(REGISTRY_REFRESH_OUTCOMES_COLLECTION);
      console.log(`[019] Created collection ${REGISTRY_REFRESH_OUTCOMES_COLLECTION}`);
    }

    const col = db.collection(REGISTRY_REFRESH_OUTCOMES_COLLECTION);
    await col.createIndex({ jobId: 1, outcome: 1 });
    await col.createIndex({ openRouterId: 1, at: -1 });
    console.log("[019] Ensured registry refresh outcome indexes");
  },
};
