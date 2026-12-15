import { ObjectId, type Db } from "mongodb";
import type { JobHandler } from "../../../../modules/job-queue/job-worker";
import { RegistryRefreshJobRepository } from "./registry-refresh-job.repository";
import type { RegistryRefreshJobPayload } from "./registry-refresh-job.schema";
import { emptyRegistryRefreshStats } from "./registry-refresh.schema";
import { executeRegistryRefreshJob } from "./registry-refresh.worker";

/** Runs a registry refresh on a worker and records how it ended on the refresh job. */
export function registryRefreshJobHandler(db: Db): JobHandler<RegistryRefreshJobPayload> {
  const repo = new RegistryRefreshJobRepository(db);
  return {
    async run({ payload, signal }) {
      await executeRegistryRefreshJob(db, new ObjectId(payload.refreshJobId), signal);
    },
    async onEnd(job, outcome, error) {
      const id = new ObjectId(job.payload.refreshJobId);
      const refresh = await repo.findById(id);
      if (!refresh || !["queued", "running"].includes(refresh.status)) return;
      const stats = refresh.stats ?? emptyRegistryRefreshStats();
      if (outcome === "cancelled") await repo.markCancelled(id, stats);
      else await repo.markFailed(id, error ?? "Registry refresh failed", stats);
    },
  };
}
