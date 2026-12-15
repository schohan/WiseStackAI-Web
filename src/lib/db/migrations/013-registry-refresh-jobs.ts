import type { Db } from "mongodb";
import { REGISTRY_REFRESH_JOBS_COLLECTION } from "../../features/model-ingestion/workflows/job-management/registry-refresh.schema.js";

export const migration013RegistryRefreshJobs: import("../migration-runner.js").Migration = {
  name: "registry-refresh-jobs",
  version: 13,
  async up(db: Db): Promise<void> {
    const names = (await db.listCollections().toArray()).map((c) => c.name);
    if (!names.includes(REGISTRY_REFRESH_JOBS_COLLECTION)) {
      await db.createCollection(REGISTRY_REFRESH_JOBS_COLLECTION);
      console.log(`[013] Created collection ${REGISTRY_REFRESH_JOBS_COLLECTION}`);
    }

    const col = db.collection(REGISTRY_REFRESH_JOBS_COLLECTION);
    await col.createIndex({ createdAt: -1 });
    await col.createIndex({ status: 1, createdAt: -1 });
    console.log("[013] Ensured registry refresh job indexes");
  },
};
