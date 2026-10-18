import type { Db } from "mongodb";
import { PLATFORM_JOBS_COLLECTION } from "../../modules/platform-jobs/platform-job.schema.js";
import { REGISTRY_REFRESH_JOBS_COLLECTION } from "../../features/model-ingestion/workflows/job-management/registry-refresh.schema.js";
import type { Migration } from "../migration-runner.js";

export const migration028PlatformJobs: Migration = {
  name: "platform-jobs",
  version: 28,
  async up(db: Db): Promise<void> {
    const names = (await db.listCollections().toArray()).map((c) => c.name);
    if (!names.includes(PLATFORM_JOBS_COLLECTION)) {
      await db.createCollection(PLATFORM_JOBS_COLLECTION);
      console.log(`[028] Created collection ${PLATFORM_JOBS_COLLECTION}`);
    }

    const jobs = db.collection(PLATFORM_JOBS_COLLECTION);
    await jobs.createIndex({ enabled: 1, nextRunAt: 1 });
    await jobs.createIndex({ type: 1, createdAt: -1 });

    const runs = db.collection(REGISTRY_REFRESH_JOBS_COLLECTION);
    await runs.createIndex({ platformJobId: 1, createdAt: -1 });
    console.log("[028] Ensured platform job indexes");
  },
};
