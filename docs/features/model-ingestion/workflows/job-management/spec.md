# Workflow: Job management

## Trigger and actor

A superadmin runs a platform job now, or the maintenance route starts a due platform job. Both call into this workflow. The actor on a manual run is the superadmin user id.

## Steps

1. `planRegistryRefresh` selects the active provider connections for the requested sources.
2. A `registryRefreshJobs` row is inserted with status `queued`, then the in-process worker sets it to `running`.
3. The worker pulls each source. OpenRouter, Artificial Analysis, and direct provider lists are adapters in this folder, not separate workflows.
4. Providers are created or updated. Staged models are upserted. Skipped rows are counted. Per-source outcomes are inserted into `registryRefreshOutcomes`.
5. After ingest, model scoring is recomputed and drift scans watched approved models.
6. The job ends as `completed`, `failed`, or `cancelled`.

## Invariants

- A run refreshes the global catalog. It is not a tenant benchmark, synthesis, or quick-compare job.
- Job status is `queued`, `running`, `completed`, `failed`, or `cancelled`.
- Trigger is `manual` or `scheduled`.
- A scoring failure is stored on the run and does not fail the ingest.
- `POST /api/admin/ops/registry-refresh-jobs` does not create a run.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/jobs` | List platform job definitions |
| POST | `/api/admin/jobs` | Create a scheduled registry refresh |
| POST | `/api/admin/jobs/:jobId/run` | Run now |
| GET | `/api/admin/ops/registry-refresh-jobs` | List runs |
| POST | `/api/admin/ops/registry-refresh-jobs` | Rejected (`410`). Use Jobs. |
| GET | `/api/admin/ops/registry-refresh-jobs/:jobId` | Run detail |
| POST | `/api/admin/ops/registry-refresh-jobs/:jobId?action=cancel` | Cancel a run |

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/registry-refresh.service.ts` | Plan, start, and cancel a run |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/registry-refresh.worker.ts` | In-process ingest |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/registry-refresh.schema.ts` | `registryRefreshJobs` document |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/registry-refresh-job.repository.ts` | Job persistence |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/registry-refresh-outcome.schema.ts` | Outcome document and labels |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/registry-refresh-outcome.repository.ts` | Outcome persistence |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/registry-refresh-targets.ts` | Which connections a run includes |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/openrouter-ingest.ts` | OpenRouter adapter |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/artificial-analysis-ingest.ts` | Artificial Analysis adapter |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/direct-provider-ingest.ts` | Direct provider adapter |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/source-identity.ts` | Family matching and inference repoint |
| `apps/control-plane/src/lib/modules/platform-jobs/` | Schedule and Run now. Stays a platform module |
| `apps/control-plane/src/pages/api/admin/ops/registry-refresh-jobs/` | List, detail, cancel |
| `apps/control-plane/src/lib/db/migrations/013-registry-refresh-jobs.ts` | Jobs collection migration |
| `apps/control-plane/src/lib/db/migrations/019-registry-refresh-outcomes.ts` | Outcomes collection migration |
