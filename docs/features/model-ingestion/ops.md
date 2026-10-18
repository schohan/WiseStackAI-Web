# Operations: Model ingestion

## Trigger

Superadmin schedules a registry refresh at `/app/admin/jobs` (`POST /api/admin/jobs`) and can run it immediately (`POST /api/admin/jobs/:jobId/run`).

`POST /api/admin/ops/registry-refresh-jobs` does not start a run. It responds `410` with "Create a scheduled job under Jobs and use Run now."

The maintenance route starts due platform jobs. A due registry-refresh job calls `planRegistryRefresh`, inserts a `registryRefreshJobs` row, and runs `executeRegistryRefreshJob` in-process.

## Schedule

Each platform job is hourly, daily, or weekly in UTC. The schedule is stored on `platformJobs`, not on `registryRefreshJobs`. The run row records `trigger: "scheduled"` or `trigger: "manual"`.

## Cancel

`POST /api/admin/ops/registry-refresh-jobs/:jobId?action=cancel` calls `RegistryRefreshService.cancelJob`. An in-process run is also flagged by `cancelRegistryRefreshInProcess`. Status becomes `cancelled`.

List and detail stay on `GET /api/admin/ops/registry-refresh-jobs` and `GET /api/admin/ops/registry-refresh-jobs/:jobId`. Recent runs are summarized on Platform Ops Overview.

## Failures

A failed run sets `registryRefreshJobs.status` to `failed` and stores `errorMessage` plus `stats.errors`. Per-source rows land in `registryRefreshOutcomes`. Models already upserted into `stagedModels` stay there. Scoring recomputation after ingest is recorded on the run and does not fail the ingest. The worker is in-process, not a BullMQ queue. A restart drops the in-memory cancel flag; the job document remains.
