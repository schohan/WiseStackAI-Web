# Module: Model Trials

## Responsibility

Run a **prompt-and-context bake-off** against the top N scored models in a category. Trials are a sibling of Evaluations inside a workspace — not a sidebar item and not an evaluation document. Catalog Compare stays a published-score spreadsheet.

Phase B ships **mock** text inference via the Execution Plane. Real OpenRouter chat is Phase C.

## Public API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/orgs/:orgId/trials/access` | auth | `{ enabled, canRead, canRun }` for tab gating |
| GET | `/api/orgs/:orgId/trials/preview` | `trial.read` | Top N snapshot (scoring; no job) |
| GET | `/api/orgs/:orgId/trials` | `trial.read` | List (`presetId` required) |
| POST | `/api/orgs/:orgId/trials` | `trial.run` | Create + submit → **202** |
| GET | `/api/orgs/:orgId/trials/:trialId/estimate` | `trial.read` | Credits + `sufficient` |
| GET | `/api/orgs/:orgId/trials/:trialId` | `trial.read` | Get + `syncFromBackend` if active |
| DELETE | `/api/orgs/:orgId/trials/:trialId` | `trial.run` | Cancel + refund |
| POST | `/api/orgs/:orgId/trials/:trialId/winner` | `trial.run` | Pick winner, optional shortlist |
| GET | `/api/admin/ops/trial-jobs` | superadmin | Cross-tenant list |
| GET/POST | `/api/admin/ops/trial-jobs/:id` | superadmin | Detail; `?action=cancel` |

All tenant routes return 403 `FEATURE_DISABLED` when `enableModelTrials` is off. Submit returns 402 `INSUFFICIENT_CREDITS` when the org cannot pay.

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `modelTrials` | Tenant | One-shot jobs (`job_id` === `_id`) |
| `evaluations` | Write shortlist | Winner → `shortlistedModelIds` / `modelIds` |

## Job shape

Create = run. Control Plane owns Mongo + credits; the Execution Plane runs inference. Polling is GET-driven `syncFromBackend` (same as evaluations).

Live run categories: `text-generation`, `reasoning`, `code`, `structured-outputs`, `tools`. Embedding / rerank / STT / TTS / vision / image return `400 LIVE_CATEGORY_UNSUPPORTED`. Ranking/preview still works for every category.

Credits: `CREDIT_COSTS.trialRun` (1 per model), reason `model_trial`. Deduct on submit; refund on fail / cancel / orphan.

Winner: persist `winnerInferenceId`; resolve a catalog `modelId` via `resolveCatalogModelIds`; append to a workspace evaluation’s shortlist. Optional `evaluationId`; otherwise the latest **draft** definition in that workspace. If none exists, return `shortlistStatus: "winner_recorded"`.

## Invariants

- Snapshot the top-N list **at create time** so later scoring changes do not rewrite an in-flight trial.
- Hide the workspace Trials tab when the flag or `trial.read` is off.
- Mock output is deterministic: `Mock output from {inferenceId}: {prompt}`.

## Permissions

- `trial.read` / `trial.run`
- Feature flag `enableModelTrials`
- Superadmin for Platform Ops

## Key files

| File | Purpose |
| --- | --- |
| `src/lib/modules/model-trials/` | Schema, repository, service |
| `src/lib/modules/trial-backend-client/` | HTTP client to Execution Plane |
| `src/lib/trial-poll.ts` | Client poll (cloned from evaluation-poll) |
| `src/components/trials/` | Workspace list, wizard, results (Svelte 5) |
| `mocks/execution-plane/src/trial-*.ts` | Mock `/trials/run` |

## Application use cases

- UC-1.13 (planned) — Engineer model trials
- UC-0.7 (planned) — Superadmin scoring weights and boosts
