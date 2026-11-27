# Module: Evaluation

## Responsibility

The Control Plane creates and stores dataset-backed evaluations, submits them over HTTP to the in-repo Python Execution Plane, and reconciles progress and results through polling and optional callbacks. It stores per-sample results and supports recommendation selection and workspace champion promotion.

See the [job lifecycle](../../02-architecture/05-eval-pipeline.md) and [workflow spec](../../features/evaluations/workflows/runs/spec.md).

## Public API (user-facing)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/evaluations` | List evaluations (filterable by team/project/status) |
| POST | `/api/orgs/:orgId/evaluations` | Create evaluation configuration (draft / ready to run per product rules) |
| GET | `/api/orgs/:orgId/evaluations/:evalId` | Get evaluation details, status, and summary |
| DELETE | `/api/orgs/:orgId/evaluations/:evalId` | Cancel evaluation |
| POST | `/api/orgs/:orgId/evaluations/:evalId/run` | Submit a run and return **202 Accepted** with **`runId`** |
| GET | `/api/orgs/:orgId/evaluations/:evalId/results` | Per-sample results |
| GET | `/api/orgs/:orgId/evaluations/:evalId/recommendations` | Three-tier recommendations when completed |
| GET | `/api/orgs/:orgId/evaluations/:runId/stream` | **(Planned)** SSE for live status/trace — see realtime module plan |
| GET | `/api/orgs/:orgId/evaluations/:evalId/export` | Export evaluation report |
| POST | `/api/orgs/:orgId/evaluations/:evalId/share` | Share results with users/teams |

## Internal API (Execution Plane → Control Plane)

Token-gated with **`INTERNAL_SERVICE_TOKEN`** (bearer). Payloads validate against [`contracts/`](../../../contracts/).

| Method | Path | Body schema (conceptual) |
| --- | --- | --- |
| POST | `/api/internal/evaluations/:runId/status` | `ExecutionStatusUpdate` |
| POST | `/api/internal/evaluations/:runId/trace` | Batched `TraceEvent` |
| POST | `/api/internal/evaluations/:runId/result` | `EvaluationResult` (idempotent apply) |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `evaluations` | Read/Write | Evaluation run records, status, `progress`, recommendations |
| `evaluationResults` | Read/Write | Per-sample scores and model responses |
| `presets` | Read | Preset requirements |
| `goldenDatasets` | Read | Dataset samples / refs for execution |
| `stagedModels` | Read | Staged model metadata for requests and reporting |
| `traces` / `traceEvents` | Read/Write | **(Planned)** trace metadata store — see trace-metadata module |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Preset / Golden Dataset / Model Registry | Scenario preset, model-selection/all-matching candidate source, and inputs for `EvalRunRequest` |
| **cross-service-contracts** | Zod parsers for wire payloads (`EvalRunRequest`, callbacks) |
| **evaluation-backend-client** | HTTP submit, poll, and cancel. Base URL resolves `EVALUATION_BACKEND_URL` before `EXECUTION_PLANE_URL`. |
| Billing | Credits / tier limits |
| Audit | Creation, completion, sharing |
| **Preset module** | Writes `acceptedForPresetId` back to evaluation on accept; clears previous evaluation's `acceptedForPresetId` when a new one is accepted |
| **Drift module** | Reads `triggeredByDriftAlertId` on evaluation creation when a drift re-evaluate flow creates the evaluation |
| **realtime** | **(Planned)** SSE bus for live UI |
| **trace-metadata** | **(Planned)** persist trace events |
| **metrics-aggregation** | **(Planned)** rollups and trend queries |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `evaluation.run` | Create and execute an evaluation |
| `evaluation.read` | View details and results |
| `evaluation.export` | Export report |

## Invariants

- Evaluations are scoped to `organizationId`, with optional `teamId` and `projectId`.
- Creation validates preset, dataset, models, candidate source, permissions, and tier/credit limits.
- Evaluation model ids may come from a scenario preset model selection (`shortlistedModelIds`); if none is set, the user can explicitly run against all models matching the scenario preset.
- **Statuses:** `queued` → `running` → `completed` | `failed` | `cancelled`. Transitions are monotonic; callback handlers reject regressions (**409**) where specified.
- **Run response:** `POST .../run` returns **202** with **`runId`**; clients poll evaluation status or subscribe via realtime when available.
- **`progress`:** `{ completed, total }` updated from status callbacks.
- **Per-model errors** stored where applicable (`errorDetails`).
- Completed runs link preset/dataset versions used (reproducibility).
- Failed evaluations include error detail per model when available.
- **`triggeredByDriftAlertId`:** set at creation time only (immutable); provides lineage from drift event to evaluation run.
- **`acceptedForPresetId`:** set via `POST /presets/:presetId/accept-evaluation` (not directly writable on the evaluation); at most one evaluation per preset has this field set at any time — accepting a new evaluation for a preset clears the field on the previously accepted evaluation.

## Document Structures

### Evaluation (illustrative)

```
{
  _id, organizationId, teamId, projectId,
  presetId, datasetId, datasetVersion,
  modelIds: [],
  candidateSource: "shortlist" | "all_matching_scenario" | "manual", // `shortlist` = workspace model selection (`shortlistedModelIds`)
  config: { metrics, runsPerSample, temperature, inferenceSettings, ... },
  status: "queued" | "running" | "completed" | "failed" | "cancelled",
  progress: { completed: number, total: number },
  recommendations: {
    performance: { modelId, rationale, scores },
    budget: { modelId, rationale, scores },
    balanced: { modelId, rationale, scores }
  },
  startedAt, completedAt,
  createdBy,

  // Set when this evaluation was created by a drift alert re-evaluate action.
  // Provides full lineage: drift event → evaluation → potential new validated selection.
  triggeredByDriftAlertId?: string,

  // Set when this evaluation's result has been accepted as the validated/final
  // selection on a scenario preset (via POST /presets/:presetId/accept-evaluation).
  // Cleared if a later evaluation is accepted for the same preset.
  acceptedForPresetId?: string,

  createdAt, updatedAt
}
```

### Evaluation Result (per sample per model)

```
{
  _id, evaluationId, organizationId,
  modelId, sampleIndex,
  input, expectedOutput, actualOutput,
  scores: { accuracy, completeness, hallucinationRate, formatCompliance },
  latencyMs, tokenUsage: { input, output },
  createdAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/features/evaluations/workflows/runs/evaluation.schema.ts` | Evaluation types and status enum; `triggeredByDriftAlertId`, `acceptedForPresetId` fields |
| `apps/control-plane/src/lib/features/evaluations/workflows/runs/evaluation.repository.ts` | Persistence; `updateProgress`, `recordPerModelError` per plan; `setAcceptedForPreset`, `clearAcceptedForPreset` |
| `apps/control-plane/src/lib/features/evaluations/workflows/runs/evaluation.service.ts` | Validation, credit guard, **enqueue** (no in-process mock execution at target state) |
| `apps/control-plane/src/lib/modules/cross-service-contracts/` | Shared contract parsers |
| `apps/control-plane/src/pages/api/orgs/[orgId]/evaluations/...` | Org-scoped routes |
| `apps/control-plane/src/pages/api/internal/evaluations/[runId]/...` | Callback routes |

## Application Use Cases

- **UC-1.4:** Run Multi-Dimensional Model Analysis
- **UC-1.5:** Get Three-Tier Recommendations
- **UC-1.7:** Run Custom Evaluation Against Golden Dataset (model selection or all matching scenario models)
- **UC-1.8:** Share and Export Evaluation Results
- **UC-1.9:** View Decision History
