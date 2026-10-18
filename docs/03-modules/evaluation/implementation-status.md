# Module: Evaluation — Implementation Status

## Overview

The Evaluation module orchestrates model evaluation runs against golden datasets — creating evaluation records, executing runs (synchronously today), storing per-sample results, and computing summaries. The target product flow creates evaluations from a scenario preset model selection, or from all models matching that scenario when none is selected, then lets users promote recommendations to the scenario's final model list. The design spec expects asynchronous execution via a job queue, three-tier recommendations generated from evaluation scores, and export as PDF/CSV. The implementation uses synchronous execution with mock results, computes a ranked summary but does not generate three-tier recommendations, and exports as CSV/JSON only. Decision history is implemented and filters evaluations that have `recommendations.selectedTier` populated (which the current run flow never does).

### Roadmap alignment (PRD + eval plans)

**Product intent** for Tier 1 evaluations is summarized in [`docs/00_-requirements/product-requirements-document.md`](../../00_-requirements/product-requirements-document.md) (golden datasets, custom evaluation, multi-dimensional analysis, three-tier recommendations, decision history).

**Target technical architecture** for the web app is **Control Plane + external Execution Plane** (Python, separate repo): BullMQ enqueue, **202 + `runId`**, internal callbacks, statuses `queued` | `running` | `completed` | `failed` | `cancelled`. See [`docs/02-architecture/05-eval-pipeline.md`](../../02-architecture/05-eval-pipeline.md), [`tasks/eval-implementation-plan.md`](../../../tasks/eval-implementation-plan.md), and [`tasks/eval-phased-implementation-plan.md`](../../../tasks/eval-phased-implementation-plan.md).

**Done toward that target (repo state):** canonical JSON Schemas under [`contracts/`](../../../contracts/), TypeScript validators in `src/lib/modules/cross-service-contracts/`, and a **mock Execution Plane** at [`mocks/execution-plane/`](../../../mocks/execution-plane/) (Phase 0 in the phased plan). The **application** flow below still describes the **legacy synchronous mock** path until orchestrator Phase 1 lands.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **List evaluations** — `GET /api/orgs/:orgId/evaluations` returns evaluations filtered by `teamId` and `projectId` (no status filter)
- **Create evaluation** — `POST` with `name`, `teamId`, `datasetId`, `datasetVersion`, `modelIds`, `config` (metrics, runsPerSample, temperature); validates dataset, dataset version, models exist, tier limits; creates evaluation in `pending` status
- **Get evaluation** — `GET /api/orgs/:orgId/evaluations/:evaluationId` returns single evaluation
- **Run evaluation** — `POST /api/orgs/:orgId/evaluations/:evaluationId/run` executes synchronously; validates credits (billing), deducts credits, generates mock results, computes summary, saves results; returns low-balance warning when applicable
- **Cancel evaluation** — `DELETE /api/orgs/:orgId/evaluations/:evaluationId` cancels `pending` or `running` evaluations (sets status to `cancelled`)
- **Get results** — `GET /api/orgs/:orgId/evaluations/:evaluationId/results` returns per-sample results with pagination (skip, limit)
- **Share evaluation** — `POST /api/orgs/:orgId/evaluations/:evaluationId/share` with `userIds`; `GET` returns `sharedWith`; validates org members; only completed evaluations can be shared
- **Export** — `GET /api/orgs/:orgId/evaluations/:evaluationId/export?format=csv|json` returns CSV or JSON report
- **Estimate credits** — `GET /api/orgs/:orgId/evaluations/:evaluationId/estimate` returns `estimatedCredits`, `modelCount`, `sampleCount` for UI cost preview
- **Decision history** — `GET /api/orgs/:orgId/decisions` lists decisions (evaluations with `recommendations.selectedTier`); filters by `from`, `to`, `teamId`, `search`; `GET /api/orgs/:orgId/decisions/:evaluationId` returns decision detail with timeline
- **Collections** — `evaluations`, `evaluationResults`; reads from `goldenDatasets`, `stagedModels`, `presets` (preset not validated on create)
- **Billing integration** — Credit-based: `estimateCreditCost(modelCount, sampleCount)`; deducts credits before run; refunds on failure
- **Tier limits** — `TIER_EVALUATION_LIMITS`: Free 0, Team 50, Platform 200, Enterprise unlimited; enforced on create via `checkEvaluationLimit`
- **Audit logging** — `evaluation.create`, `evaluation.run`, `evaluation.complete`, `evaluation.cancel`, `evaluation.export`, `evaluation.share`
- **Permissions** — `evaluation.run`, `evaluation.read` enforced; `evaluation.export` exists in RBAC but export route uses `evaluation.read`

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/orgs/:orgId/evaluations` | Yes | evaluation.read | List evaluations (teamId, projectId filters) |
| POST | `/api/orgs/:orgId/evaluations` | Yes | evaluation.run | Create evaluation |
| GET | `/api/orgs/:orgId/evaluations/:evaluationId` | Yes | evaluation.read | Get evaluation detail |
| DELETE | `/api/orgs/:orgId/evaluations/:evaluationId` | Yes | evaluation.run | Cancel evaluation |
| POST | `/api/orgs/:orgId/evaluations/:evaluationId/run` | Yes | evaluation.run | Run evaluation (sync) |
| GET | `/api/orgs/:orgId/evaluations/:evaluationId/results` | Yes | evaluation.read | Get per-sample results |
| GET | `/api/orgs/:orgId/evaluations/:evaluationId/share` | Yes | evaluation.read | Get shared-with list |
| POST | `/api/orgs/:orgId/evaluations/:evaluationId/share` | Yes | evaluation.read | Share with users |
| GET | `/api/orgs/:orgId/evaluations/:evaluationId/export` | Yes | evaluation.read | Export CSV/JSON |
| GET | `/api/orgs/:orgId/evaluations/:evaluationId/estimate` | Yes | evaluation.read | Get credit cost estimate |
| GET | `/api/orgs/:orgId/decisions` | Yes | evaluation.read | List decision history |
| GET | `/api/orgs/:orgId/decisions/:evaluationId` | Yes | evaluation.read | Get decision detail |

## Code Structure

| File | Lines | Purpose |
|------|-------|---------|
| `src/lib/features/evaluations/workflows/runs/evaluation.schema.ts` | 166 | `EvaluationDocument`, `EvaluationResultDocument`, `CreateEvaluationInput`, `EvaluationConfig`, `EvaluationStatus`, `SharedWith`, `EvaluationSummary`, `ModelResult`, `TIER_EVALUATION_LIMITS`, `AVAILABLE_METRICS`, error classes |
| `src/lib/features/evaluations/workflows/runs/evaluation.repository.ts` | 239 | `findByTeam`, `findByProject`, `findAll`, `findById`, `create`, `updateStatus`, `saveSummary`, `saveRecommendations`, `addSharedWith`, `getSharedWith`, `findSharedWithUser`, `saveResults`, `getResults`, `deleteResultsByEvaluation`, `countThisMonth` |
| `src/lib/features/evaluations/workflows/runs/evaluation.service.ts` | 531 | `createEvaluation`, `runEvaluation`, `getEvaluation`, `getEstimatedCreditCost`, `getEvaluationReport`, `getResults`, `cancelEvaluation`, `listEvaluations`, `exportAsCSV`, `exportAsJSON`, `shareEvaluation`, `getSharedWith`; mock engine: `generateMockResults`, `computeSummary` |
| `src/lib/features/evaluations/workflows/runs/decision-history.service.ts` | 287 | `getDecisionHistory`, `getDecisionDetail`, `searchDecisions`; filters by `recommendations.selectedTier` |
| `src/pages/api/orgs/[orgId]/evaluations/index.ts` | 244 | GET list, POST create |
| `src/pages/api/orgs/[orgId]/evaluations/[evaluationId].ts` | 130 | GET detail, DELETE cancel |
| `src/pages/api/orgs/[orgId]/evaluations/[evaluationId]/run.ts` | 106 | POST run (sync) |
| `src/pages/api/orgs/[orgId]/evaluations/[evaluationId]/results.ts` | 79 | GET results |
| `src/pages/api/orgs/[orgId]/evaluations/[evaluationId]/share.ts` | 161 | GET sharedWith, POST share |
| `src/pages/api/orgs/[orgId]/evaluations/[evaluationId]/export.ts` | 105 | GET export (csv/json) |
| `src/pages/api/orgs/[orgId]/evaluations/[evaluationId]/estimate.ts` | 69 | GET credit estimate |
| `src/pages/api/orgs/[orgId]/decisions/index.ts` | 87 | GET decision history |
| `src/pages/api/orgs/[orgId]/decisions/[evaluationId].ts` | 69 | GET decision detail |

**Total:** ~2,100+ lines across evaluation module and API routes.

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|------|
| **Flow 2.2: Run Multi-Dimensional Model Analysis** | Partially supported | Evaluation runs with mock results; no real AI inference; summary computed but not three-tier recommendations |
| **Flow 2.3: Get Three-Tier Recommendations** | Not supported | No `GET /evaluations/:evalId/recommendations`; evaluation run never generates or saves recommendations; decision history expects evaluations with recommendations |
| **Flow 3.2: Run Custom Evaluation Against Golden Dataset** | Partially supported | Create + run flow works with explicit `modelIds`; target model-selection/all-matching scenario candidate source is not implemented; mock engine generates synthetic scores; no real model inference; no failure analysis per model |
| **Flow 4.1: Share and Export Evaluation Results** | Partially supported | Share with users implemented; export CSV/JSON; no PDF; no share with teams/org; Leader approval not implemented |
| **Flow 4.2: View Decision History** | Partially supported | API and service implemented; filters evaluations with `recommendations.selectedTier` — but run flow never populates this, so decision history is empty unless data seeded manually |
| **UC-1.4: Run Multi-Dimensional Model Analysis** | Partially supported | Evaluation creation and run work; mock comparison only |
| **UC-1.5: Get Three-Tier Recommendations** | Not supported | Recommendations not generated from evaluation scores |
| **UC-1.7: Run Custom Evaluation Against Golden Dataset** | Partially supported | Golden dataset + models + config; mock execution |
| **UC-1.8: Share and Export Evaluation Results** | Partially supported | Share users, export CSV/JSON |
| **UC-1.9: View Decision History** | Partially supported | API works; no evaluations have recommendations unless externally populated |

## Gaps: Design vs Implementation

### API and Routes

| Design Spec | Implementation | Gap |
|-------------|----------------|------|
| `GET /evaluations/:evalId/recommendations` | — | **Not implemented.** No route; no service method to return recommendations. |
| `POST /evaluations/:evalId/export` | `GET /evaluations/:evalId/export?format=csv\|json` | Method differs (POST vs GET); design expects POST. |
| Export as PDF/CSV | Export as CSV/JSON | **PDF not implemented.** JSON added; PDF missing. |
| `evaluation.export` permission for export | `evaluation.read` used on export route | Export route should use `evaluation.export` per design. |

### Execution Model

| Design Spec | Implementation | Gap |
|-------------|----------------|------|
| Create and **enqueue** a new evaluation run | POST create returns 201 with evaluation; run is separate POST | Design: create + enqueue in one call. Implementation: create then explicit run. |
| Background Worker executes evaluation | `runEvaluation` executes synchronously in request | **No job queue.** No Background Worker. Execution is synchronous. |
| Job Queue enqueues execution jobs | — | **No job queue.** |
| API returns `202 Accepted` when run enqueued; clients poll | POST run returns 200 with completed evaluation | **No 202.** Run is sync; no polling. |
| Status `queued` → `running` → `complete` \| `failed` | Status `pending` → `running` → `completed` \| `failed` \| `cancelled` | `queued` vs `pending`; `complete` vs `completed`; `cancelled` added. |

### Recommendations

| Design Spec | Implementation | Gap |
|-------------|----------------|------|
| Recommendation Engine generates three-tier recommendations from evaluation scores | `evaluation.service` computes `EvaluationSummary` (modelResults with rank); never calls recommendation engine; never calls `saveRecommendations` | **Recommendations never generated or saved.** Design: performance, budget, balanced with modelId, rationale, scores. Implementation: summary only. |
| `evaluations.recommendations`: `{ performance, budget, balanced }` | Schema has `recommendations?: RecommendationSetDocument`; repository has `saveRecommendations`; service never invokes it | Structure exists but is never populated by run flow. |
| Decision history shows evaluations with selected tier | `DecisionHistoryService` filters `recommendations.selectedTier` exists | Decision history returns empty for all evaluations created by current flow. |

### Validation and Invariants

| Design Spec | Implementation | Gap |
|-------------|----------------|------|
| Evaluation model set can come from scenario preset model selection or all matching models when none is selected | Request must include explicit `modelIds`; preset is optional metadata only | No candidate-source handling or automatic model resolution from scenario presets. |
| Evaluation creation validates **preset exists** | `createEvaluation` validates dataset, dataset version, models, tier limit; does **not** validate preset when `presetId` provided | Preset validation missing. |
| Preset module loads preset requirements to determine models | Preset not used in create or run | Models come from request `modelIds`; preset is optional metadata only. |
| Failed evaluations include error details per model (rate limit, timeout, API error) | `updateStatus(..., "failed")` on catch; no per-model error details stored | No structured error details per model. |

### Document Structures

| Design Spec | Implementation | Gap |
|-------------|----------------|------|
| `config.inferenceSettings: {}` | `EvaluationConfig` has `metrics`, `runsPerSample`, `temperature`; no `inferenceSettings` | `inferenceSettings` not in schema. |
| `progress: { completed, total }` | No `progress` field on `EvaluationDocument` | Progress not tracked; no partial completion visibility. |
| Evaluation Result: `tokenUsage: { input, output }` | `metadata: { latencyMs, tokenCount, cost }` | Single `tokenCount` vs separate input/output. |
| Evaluation Result: per sample per model | Implementation has `runIndex` (per sample per model **per run**) | Supports `runsPerSample`; design did not specify run index. |

### List and Filtering

| Design Spec | Implementation | Gap |
|-------------|----------------|------|
| List filterable by **team/project/status** | List filterable by teamId, projectId only | **Status filter not implemented.** |

### Share

| Design Spec | Implementation | Gap |
|-------------|----------------|------|
| Share with users, **teams**, or **org** | Share with users only (`userIds`) | Share with teams or org not implemented. |

### Key Files Path

| Design Spec | Implementation | Gap |
|-------------|----------------|------|
| `src/lib/modules/evaluation/` (singular) | `src/lib/features/evaluations/workflows/runs/` (plural) | Directory name differs. |
| `[evalId]` in routes | `[evaluationId]` in routes | Param name differs. |

## Integration Points

| Module | Integration |
|--------|-------------|
| **Golden Dataset** | `GoldenDatasetRepository` for dataset and version validation; `getVersionByNumber` for samples |
| **Model Registry** | `STAGED_MODELS_COLLECTION` for model validation and loading; `ModelDocument` for mock latency/cost |
| **Billing** | `BillingRepository` for balance, `deductCredits`, `addCredits` (refund); credit-based costing |
| **Audit** | `AuditLogRepository`, `createAuditEntry` for evaluation lifecycle and export/share |
| **Preset** | `presetId` stored on evaluation; preset not validated or loaded during create/run |
| **Recommendation Engine** | Not integrated. Preset recommendation service is separate; no evaluation-scoped recommendation generation from scores |
| **RBAC** | `evaluation.run`, `evaluation.read`; `evaluation.export` defined but export route uses `evaluation.read` |
| **Organization** | `resolveTenantContext`; `organizations.plan` for `TIER_EVALUATION_LIMITS` |

## Enhancement Context

- **Recommendations from evaluation scores** — Implement an evaluation-scoped recommendation engine (or extend the existing one) that takes `EvaluationSummary` / per-model scores and produces performance, budget, balanced picks. Call it after `saveSummary` in `runEvaluation` and persist via `saveRecommendations`. Add `GET /evaluations/:evalId/recommendations` route.
- **Async execution** — Introduce a job queue (e.g. BullMQ, Inngest) and Background Worker. POST create could enqueue; POST run could trigger worker. Return 202 when enqueued; clients poll GET evaluation for status.
- **Real inference** — Replace `generateMockResults` with actual AI provider API calls. Design dependencies: Model Registry for API config, Golden Dataset for samples.
- **Export** — Add PDF export; consider POST for export if design alignment is required; use `evaluation.export` permission on export route.
- **Scenario candidate source** — When `presetId` is provided, validate the scenario preset and derive or validate `modelIds` from `shortlistedModelIds`; if no model selection exists, support an explicit `all_matching_scenario` candidate source.
- **Preset validation** — When `presetId` is provided on create, validate preset exists. Optionally load preset to derive or validate `modelIds`.
- **Final model promotion** — After recommendations are accepted, update the scenario preset final model list and audit the promotion.
- **Status filter** — Add `?status=pending|running|completed|failed|cancelled` to GET list.
- **Share with teams/org** — Extend share to accept `teamIds` or org-wide share.
- **Progress tracking** — Add `progress: { completed, total }` for long-running evaluations; update during execution.
- **Per-model error details** — On failure, store `errorDetails: { [modelId]: { code, message } }` for rate limit, timeout, API error.
- **Decision history data** — Until recommendations are generated, decision history will remain empty. Consider seeding or a migration to backfill from preset recommendations if evaluations were linked to presets.
