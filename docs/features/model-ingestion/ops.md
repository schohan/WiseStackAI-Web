# Operations: Model ingestion

## Trigger

Superadmin schedules a registry refresh at `/app/admin/jobs` (`POST /api/admin/jobs`) and can run it immediately (`POST /api/admin/jobs/:jobId/run`).

`POST /api/admin/ops/registry-refresh-jobs` does not start a run. It responds `410` with "Create a scheduled job under Jobs and use Run now."

Maintenance (`main.mjs maintenance`, see runbook 10) starts due platform jobs. Both "Run now" and a due schedule call `RegistryRefreshService.triggerJob`: it calls `planRegistryRefresh`, inserts a `registryRefreshJobs` row, and queues a `registry_refresh` job in `jobQueue` (one attempt; at most one active refresh, keyed `registry_refresh`). A worker claims it and runs `executeRegistryRefreshJob` through `registry-refresh-job.ts`. A second trigger while one is queued or running is refused. Queued and running refreshes show under Platform Ops → Job queue.

## Schedule

Each platform job is hourly, daily, or weekly in UTC. The schedule is stored on `platformJobs`, not on `registryRefreshJobs`. The run row records `trigger: "scheduled"` or `trigger: "manual"`.

## Cancel

`POST /api/admin/ops/registry-refresh-jobs/:jobId?action=cancel` calls `RegistryRefreshService.cancelJob`, which calls `requestCancel` on the queue job. A queued job is cancelled at once. A running one is flagged; the worker holding it sees the flag within a few seconds and aborts, and the handler's `onEnd` marks the refresh `cancelled`. Any web replica can take the request. A refresh with no queue job left (for example one whose worker died) is marked `cancelled` directly.

List and detail stay on `GET /api/admin/ops/registry-refresh-jobs` and `GET /api/admin/ops/registry-refresh-jobs/:jobId`. Recent runs are summarized on Platform Ops Overview.

## Failures

A failed run sets `registryRefreshJobs.status` to `failed` and stores `errorMessage` plus `stats.errors`. Per-source rows land in `registryRefreshOutcomes`. Models already upserted into `stagedModels` stay there. Scoring recomputation after ingest is recorded on the run and does not fail the ingest. A refresh runs in a worker process from the MongoDB job queue. If its worker dies, the lease runs out and the job is not retried (one attempt); `onEnd` marks the refresh `failed`, and the next scheduled run or "Run now" starts again.
