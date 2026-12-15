import type { Db } from "mongodb";
import { REGISTRY_REFRESH_JOBS_COLLECTION } from "../../features/model-ingestion/workflows/job-management/registry-refresh.schema.js";
import type { Migration } from "../migration-runner.js";

export const migration035RegistryRefreshSourceIndexes: Migration = {
  name: "registry-refresh-source-indexes",
  version: 35,
  async up(db: Db): Promise<void> {
    const jobs = db.collection(REGISTRY_REFRESH_JOBS_COLLECTION);
    await jobs.createIndexes([
      { key: { providerConnectionId: 1, createdAt: -1 } },
      { key: { providerConnectionIds: 1, createdAt: -1 } },
    ]);
  },
};
