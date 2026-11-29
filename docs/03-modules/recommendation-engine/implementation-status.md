# Module: Recommendation Engine — Implementation Status

## Overview

The Recommendation Engine generates three-tier recommendations (Performance, Budget, Balanced) from preset-to-registry matching and completed benchmarks. It filters models by constraints, ranks by quality and cost, and produces deterministic tier picks with rationale and explicit projected-versus-observed economics.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **generateFromPresetMatch equivalent** — `generateRecommendations(preset, models, providers)` in `recommendation.engine.ts`; invoked by `RecommendationService.getRecommendations` via `presetService.matchPresetToModels(presetId)`
- **Three-tier recommendations** — Performance (max capability), Budget (cost-optimized), Balanced (best value per dollar)
- **Hard constraint filtering** — Compliance (HIPAA, GDPR, SOC2, data residency), `minContextWindow`
- **Tier selection logic** — Performance: aggregate benchmark score; Budget: lowest cost with optional `minPerformance`; Balanced: performance-per-dollar ratio
- **Recommendation economics** — declared-workload projections expose per-request, monthly, and annual USD fields; benchmark recommendations separately expose `observedTestRunCostUsd`. The legacy `projectedMonthlyCost` alias is emitted only when a real projection exists.
- **Shared methodology** — projections use the FinOps cost domain, effective org/team/workspace workload profile, captured registry pricing, asymmetric input/output tokens, and explicit missing-price/excluded-extra metadata.
- **Metadata** — `totalModelsConsidered`, `modelsExcluded`, `unsatisfiedConstraints` (when no models qualify)
- **Single model / no models** — Single qualifying model returns one recommendation with explanation; zero qualifying models returns empty with `unsatisfiedConstraints`
- **Deterministic ranking** — No randomness in tier selection
- **Selection and override** — `selectRecommendation` persists `selectedTier`, `selectedBy`, `selectedAt`, `overrideReason`; optional reason for override
- **Audit logging** — `recommendation.generate` and `recommendation.select` logged via AuditLogRepository
- **API routes** — `GET` and `POST` under `/api/orgs/:orgId/presets/:presetId/recommendations` (exposed via Preset module; design spec says "no public routes" but implementation exposes via preset path)
- **Permissions** — `preset.read` for GET; `benchmark.run` for POST (selection)

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/orgs/:orgId/presets/:presetId/recommendations` | Yes | preset.read | Get or generate three-tier recommendations for preset |
| POST | `/api/orgs/:orgId/presets/:presetId/recommendations` | Yes | benchmark.run | Select recommendation tier (body: `{ tier, reason? }`) |

## Code Structure

| File | Lines | Purpose |
|------|-------|---------|
| `apps/control-plane/src/lib/modules/recommendation-engine/recommendation.schema.ts` | 96 | `RecommendationTier`, `Recommendation`, `RecommendationMetadata`, `RecommendationSetDocument`, `RecommendationEngineResult`, `RECOMMENDATION_SETS_COLLECTION`, error classes |
| `apps/control-plane/src/lib/modules/recommendation-engine/recommendation.repository.ts` | 83 | `findByPresetId`, `findById`, `save`, `upsertByPresetId`, `updateSelection` |
| `apps/control-plane/src/lib/modules/recommendation-engine/recommendation.service.ts` | 153 | `getRecommendations`, `selectRecommendation`; orchestrates preset matching, model/provider loading, engine call, persistence, audit |
| `apps/control-plane/src/lib/modules/recommendation-engine/recommendation.engine.ts` | 334 | `generateRecommendations`; `filterHardConstraints`, `selectPerformanceTier`, `selectBudgetTier`, `selectBalancedTier`, `buildRecommendation`, helpers |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/[presetId]/recommendations.ts` | 163 | GET recommendations, POST select tier; auth, tenant context, permission checks |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|------|
| **Flow 2.3: Get Three-Tier Recommendations** (AI/ML Engineer) | Supported | Preset-based: GET recommendations returns Performance/Budget/Balanced; POST selects tier; decision recorded in audit trail. Preset-scoped only. |
| **Flow 2.1: Create and Manage a Preset** | Supported | Create preset → view recommendations; recommendations generated on GET for preset detail |
| **UC-1.5: Get Three-Tier Recommendations** | Partially supported | Preset path: fully supported. Benchmark path: not supported (recommendations generated post-benchmark per design). |
| **Flow 2.1: Review and Approve Three-Tier Recommendations** (Engineering Leader) | Partially supported | Selection via POST with optional override reason; audit logged. No dedicated approval queue or notification; Leader would use same preset recommendations endpoint. |
| **Flow 2.2: Override a Recommendation with Documented Reason** (Engineering Leader) | Supported | POST accepts `reason`; stored as `overrideReason`; audit logged |

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|-----------------|-----|
| `generateFromBenchmark(benchmarkId)` | Benchmark service generates and persists recommendations after backend results | Implemented in the benchmark workflow; benchmark economics retain observed test-run cost separately from declared-workload projections. |
| `generateFromPresetMatch(presetId, matchedModels)` | `generateRecommendations(preset, models, providers)` | Implemented; signature differs (preset + models + providers directly vs presetId + matchedModels). |
| No public routes — internal module | GET/POST `/api/orgs/:orgId/presets/:presetId/recommendations` | Design: "internal module called by Benchmark and Preset." Implementation: exposed via REST API under preset path. |
| `benchmarks` — Write: Writes `recommendations` field on benchmark document | `recommendationSets` collection (upsert by presetId) | Design: writes to benchmarks. Implementation: separate `recommendationSets` collection; no persistence to benchmarks. |
| `benchmarkResults` — Read: per-sample scores for scoring | — | Never used. Benchmark-based recommendations would read `benchmarkResults`; that path is unimplemented. |
| `modelsExcluded: { reason: string, count: number }[]` | `modelsExcluded: number` | Design: array of reason/count pairs. Implementation: single number. |
| `scoring.ts` — Scoring utilities (weighted scoring, normalization) | — | **File does not exist.** Design lists `scoring.ts` in Key Files. Implementation inlines scoring in `recommendation.engine.ts` (aggregateLeaderboardScoreScore, totalCostPer1k, etc.). |
| UC-1.7: Run Custom Benchmark Against Golden Dataset (recommendations generated post-benchmark) | Not implemented | Benchmark run does not generate recommendations; no integration from Benchmark module to Recommendation Engine. |

## Integration Points

| Module | Integration |
|--------|-------------|
| **Preset** | `PresetService.matchPresetToModels(presetId)` returns matched models; `PresetService.getPreset` for preset requirements; recommendations API nested under preset route |
| **Model Registry** | `ModelRegistryRepository.findModelsByIds`, `findProvidersByIds` for model metadata, pricing, benchmarks, compliance, latency |
| **Audit** | `AuditLogRepository.log` for `recommendation.generate` and `recommendation.select` |
| **Benchmark** | Generates recommendations after result aggregation and persists them on the benchmark. Observed test-run economics and optional workload projections remain separate. |

## Enhancement Context

- **Benchmark-based recommendations** — Implement `generateFromBenchmark(benchmarkId)`: read `benchmarkResults` for per-sample scores, aggregate per model, produce three-tier picks from benchmark scores (not registry benchmarks). Call after `saveSummary` in `runBenchmark`; persist via `benchmark.repository.saveRecommendations`. Add `GET /benchmarks/:evalId/recommendations` route.
- **scoring.ts** — Extract weighted scoring, normalization, and benchmark aggregation into `scoring.ts` if reuse or testability is needed; design spec lists it but it is optional for current implementation.
- **modelsExcluded structure** — Design spec expects `{ reason: string, count: number }[]`; current `modelsExcluded: number` is sufficient for basic UX. Consider enriching for richer constraint reporting.
- **Decision history data source** — Decision history queries benchmarks with `recommendations.selectedTier`. Preset recommendations are stored in `recommendationSets`; benchmark recommendations would be embedded in benchmarks. Until benchmark recommendations are implemented, decision history may need to also query `recommendationSets` or benchmarks must be linked to preset recommendations when applicable.
