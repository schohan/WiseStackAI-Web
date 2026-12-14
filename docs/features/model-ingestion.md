# Feature: Model ingestion

## Purpose

Keeps the global model catalog current. A superadmin stores provider sources; a registry refresh pulls each active
source into `providers` and `stagedModels`; a superadmin then promotes staged rows into the live catalog.

Non-goals:

- The live catalog, browse UI and staged promote belong to [model registry](model-registry.md).
- Score recomputation belongs to [model scoring](model-scoring.md); a refresh calls it at the end.
- Drift watches belong to [drift](drift.md); a refresh calls the watched-model scan at the end.
- Schedules belong to platform jobs (`lib/modules/platform-jobs/`). This feature runs the refresh they start.

## Workflows

### Source management

Trigger: a superadmin edits sources on `/app/admin/registry?tab=sources` (`/app/admin/providers` redirects there).

Steps:

1. Routes under `pages/api/admin/provider-connections/` check `requireAuth` and `requireSuperadmin`.
2. Create, update, delete or import a `providerConnections` document. Adapters are `openrouter`,
   `artificial-analysis` (aggregates) and `openai-compatible`, `anthropic` (direct, with `catalogProviderSlug`).
   `GET presets` lists the built-in source presets (`providerSourcePresets`).
3. Secrets are encrypted with AES-256-GCM under `PROVIDER_CREDENTIALS_KEY` (`credentials-crypto.ts`). Responses use
   `ProviderConnectionView`, which never carries ciphertext or plaintext.
4. `POST [connectionId]/test` checks that the source answers with its key (`provider-connection-health.ts`).
5. Changes are audited.

Invariants:

- `slug` is unique. Status is `active` or `inactive`; inactive sources are not refreshed.
- Plaintext secrets are never stored or returned.

### Registry refresh

Trigger: a superadmin creates a schedule or clicks **Run now** at `/app/admin/jobs` (`POST /api/admin/jobs`,
`POST /api/admin/jobs/[jobId]/run`), the maintenance pass starts a due schedule (`platform-job-scheduler.ts`), or a
superadmin refreshes one source (`POST /api/admin/ops/registry-refresh-jobs` with `sourceId`).

Steps:

1. `RegistryRefreshService.triggerJob` refuses if a refresh is already `queued` or `running`, then
   `planRegistryRefresh` picks the active connections for the request.
2. It inserts a `registryRefreshJobs` row (`queued`) and enqueues a `registry_refresh` job in `jobQueue`
   (`maxAttempts: 1`, one active refresh at a time via the queue's active key).
3. A worker claims the job and runs `executeRegistryRefreshJob` through `registry-refresh-job.ts`.
4. Each source is pulled by its adapter (`openrouter-ingest.ts`, `artificial-analysis-ingest.ts`,
   `direct-provider-ingest.ts`). Providers are created or updated, staged models are upserted, per-source outcomes go
   to `registryRefreshOutcomes`. Staged rows marked `dataQuality: "complete"` are not overwritten.
5. At the end the worker recomputes model scores, scans watched approved models for drift, and fills missing
   examples. Failures in these steps are recorded or logged and do not fail the refresh.
6. The run ends `completed`, `failed` or `cancelled`.

Invariants:

- A refresh writes the global catalog staging area. It never promotes into `inferenceModels`.
- Trigger is `manual` or `scheduled`. Queued jobs carry only the refresh job id.
- Key per connection (`resolveRefreshApiKey`): the key stored on the connection first. Artificial Analysis then falls
  back to `ARTIFICIAL_ANALYSIS_API_KEY`. OpenRouter refresh does not fall back to `OPENROUTER_API_KEY`; without a
  stored key that source fails.

### Inference credentials

Model calls elsewhere (Quick Compare, benchmarks, synthesis) resolve a key per call in the worker with
`resolveInferenceCredentials`: an active direct connection for the provider first, then the active OpenRouter
connection's stored key, then `OPENROUTER_API_KEY`.

## Access

Every route requires a session and the superadmin role (`requireSuperadmin`). There is no ingestion permission in the
RBAC catalog.

## Data

Written: `providerConnections`, `registryRefreshJobs`, `registryRefreshOutcomes`, `stagedModels`, `providers`, and the
`registry_refresh` entry in `jobQueue`. A refresh also touches promoted `inferenceModels` rows: it repoints them by source identity and marks router-alias
rows inactive.

Read: `platformJobs` (schedule), `providerSourcePresets`.

## Config and flags

Env keys are defined in `lib/config.ts`. No feature flag or `systemConfig` key.

| Key | Effect |
| --- | --- |
| `PROVIDER_CREDENTIALS_KEY` | 32-byte base64 key. Required to store or read source secrets. |
| `OPENROUTER_API_KEY` | Inference fallback only; not used by refresh. |
| `OPENROUTER_MODELS_URL` | Defaults to the public OpenRouter models URL. |
| `ARTIFICIAL_ANALYSIS_API_KEY` | Fallback key for the Artificial Analysis source. Without it and without a stored key, models only get the indexes OpenRouter carries. |
| `ARTIFICIAL_ANALYSIS_MODELS_URL` | Defaults to the public Artificial Analysis models URL. |

## Operations

- Schedule: each platform job is hourly, daily or weekly in UTC, stored on `platformJobs`.
- Cancel: `POST /api/admin/ops/registry-refresh-jobs/[jobId]?action=cancel` calls `cancelJob`, which requests cancel
  on the queue job. A queued job stops at once; a running one aborts within seconds and `onEnd` marks it
  `cancelled`. A refresh whose queue job is gone is marked `cancelled` directly.
- Failure: the run gets `status: failed`, `errorMessage` and `stats.errors`. Rows already upserted stay. A dead worker
  is not retried (one attempt); `onEnd` marks the run `failed` and the next schedule or Run now starts again.
- Runs show under Platform Ops (job queue and refresh detail) and `GET /api/admin/ops/registry-refresh-jobs`.
- Runbooks: `docs/runbooks/02-platform-setup.md`, `docs/runbooks/10-reporting-and-maintenance.md`.

## Code map

| Path | Role |
| --- | --- |
| `lib/features/model-ingestion/workflows/source-management/` | Connections, presets, import, health check, crypto, `resolve-credentials.ts` |
| `lib/features/model-ingestion/workflows/job-management/registry-refresh.service.ts` | Plan, trigger, cancel, list |
| `lib/features/model-ingestion/workflows/job-management/registry-refresh-job.ts` | `registry_refresh` queue handler |
| `lib/features/model-ingestion/workflows/job-management/registry-refresh.worker.ts` | The refresh itself |
| `lib/features/model-ingestion/workflows/job-management/registry-refresh-targets.ts` | Which connections a run includes |
| `lib/features/model-ingestion/workflows/job-management/source-identity.ts` | Family matching and inference repoint |
| `lib/modules/job-queue/job-handlers.ts` | Registers the handler |
| `lib/modules/platform-jobs/` | Schedules and Run now |
| `pages/api/admin/provider-connections/` | Source routes, incl. `presets.ts`, `import.ts`, `[connectionId]/test.ts` |
| `pages/api/admin/jobs/`, `pages/api/admin/ops/registry-refresh-jobs/` | Schedule, run, list, detail, cancel |
| `components/admin/AdminProviders.svelte`, `components/admin/jobs/AdminJobsShell.svelte` | Sources and Jobs UI |
