# Module: Analysis — Implementation Status

## Overview

The Analysis module provides multi-dimensional model comparison across performance (benchmarks), cost (API pricing at volume levels), compliance (HIPAA, GDPR, SOC2, data residency), and latency (P50, P95, P99). It supports comparing 2–10 models, optionally augmented by preset-matched models, and returns structured comparison data consumed by the Compare UI.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **Model comparison** — `compareModels(modelIds, presetId?)` returns `ComparisonResult` with models and four dimension types
- **Preset augmentation** — Optional `presetId` merges preset-matched models with explicitly provided `modelIds`; deduplicates and enforces 2–10 model limit
- **Performance dimension** — Extracts benchmarks from model documents (MMLU, HumanEval, custom keys); normalizes scores (0–100) per benchmark; handles missing data as `null`
- **Cost dimension** — Accepts a named inline workload or the effective workspace workload profile and returns asymmetric input/output pricing plus per-request, monthly, and annual projections. Legacy synthetic volume bands remain available when no planning scenario is supplied.
- **Compliance dimension** — Exposes HIPAA, GDPR, SOC2, and data residency per model from registry data
- **Latency dimension** — Exposes P50, P95, P99 per model (from registry); returns three `LatencyDimension` entries (one per percentile) with full entries for frontend filtering
- **Validation** — 2–10 valid ObjectIds required; `AnalysisValidationError` for insufficient models or invalid IDs
- **API route** — POST `/api/orgs/:orgId/analysis/compare` with auth, tenant context, `model.browse` permission, JSON body validation
- **UI integration** — `CompareView.svelte` and `ComparisonTable.svelte` consume the API; `/app/compare` page renders the comparison UI

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| POST | `/api/orgs/:orgId/analysis/compare` | Yes | model.browse | Compare 2–10 models; accepts optional `presetId` plus `workloadProfile` or `inlineScenario`; returns `ComparisonResult` |

## Code Structure

| File | Lines | Purpose |
|------|-------|---------|
| `apps/control-plane/src/lib/modules/analysis/analysis.schema.ts` | 101 | `COST_VOLUME_LEVELS`, `ComparisonModel`, `PerformanceScore`, `PerformanceDimension`, `CostBreakdown`, `CostDimension`, `ComplianceEntry`, `ComplianceDimension`, `LatencyEntry`, `LatencyDimension`, `ComparisonResult`, `CompareModelsInput`, `AnalysisValidationError` |
| `apps/control-plane/src/lib/modules/analysis/analysis.service.ts` | 217 | `AnalysisService.compareModels()`; dimension computations: `computePerformance`, `computeCost`, `computeCompliance`, `computeLatency`; `toComparisonModel` helper |
| `apps/control-plane/src/pages/api/orgs/[orgId]/analysis/compare.ts` | 94 | POST handler: auth, tenant context, `model.browse`, body validation, `AnalysisService.compareModels`, error handling |
| `apps/control-plane/src/components/analysis/CompareView.svelte` | 484 | UI: model/preset selection, compare action, dimension toggles, results display |
| `apps/control-plane/src/components/analysis/ComparisonTable.svelte` | 405 | Renders comparison table from `ComparisonResult` |
| `apps/control-plane/src/pages/app/compare.astro` | 22 | App page wrapping `CompareView` with auth and org context |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|------|
| **AI/ML Engineer Flow 2.2: Run Multi-Dimensional Model Analysis** | Supported | Select 2–10 models (or preset); POST compare; view performance, cost, compliance, latency. Drill into dimensions and re-rank via UI. |
| **AI/ML Engineer Flow 2.1: Create and Manage a Preset** | Supported (partial) | Preset can be used to augment comparison via `presetId`; preset-matched models merged with manual selection |
| **AI/ML Engineer Flow 2.3: Get Three-Tier Recommendations** | Not implemented | No Performance/Budget/Balanced recommendations; no decision history or share-with-Leader flow |

## Gaps: Design vs Implementation

**Note:** No design spec exists for this module. Gaps are inferred from user flows and typical analysis expectations.

| Gap | Description |
|-----|-------------|
| **Three-tier recommendations** | Flow 2.3: No "Performance / Budget / Balanced" recommendations; no rationale or decision history |
| **Drill and re-rank** | Flow 2.2: UI supports dimension toggles; no explicit filter/sort by priority or re-ranking logic in backend |
| **Missing benchmark handling** | Flow 2.2 alternative: "Missing benchmark → show 'data unavailable' instead of hiding model." Implementation shows `null` for missing values; frontend may or may not display "data unavailable" |
| **Cost by region** | Cost is computed from global pricing; no region-specific cost projection |
| **Latency by region** | Latency entries are flat; model-registry `ModelLatency` does not appear to be region-scoped in schema; Flow 2.2 mentions "P50, P95, P99 by region" |
| **Export** | No PDF/CSV export of comparison results |
| **Audit logging** | No audit entry when comparison is run (unlike project/preset create/update) |
| **Team/project scoping** | Comparison is org-scoped only; no team or project context for presets or decision history |

## Integration Points

- **Model Registry** — `ModelRegistryRepository.findModelsByIds`, `findProvidersByIds`; uses `ModelDocument` (benchmarks, pricing, compliance, latency) and `ProviderDocument` (name, slug)
- **Presets** — `PresetService.matchPresetToModels(presetId)` to augment model list when `presetId` provided
- **RBAC** — `model.browse` permission via `requirePermission`; org-scoped via `resolveTenantContext`
- **Auth** — `requireAuth` for session; tenant context from `params.orgId`
- **UI** — `CompareView.svelte` fetches models and presets from org APIs, POSTs to `/api/orgs/:orgId/analysis/compare`, renders `ComparisonTable`

## Enhancement Context

- **Latency dimension structure** — Each `LatencyDimension` has `percentile` ("p50"|"p95"|"p99") but entries contain all three values; frontend selects the relevant percentile for display. Consider flattening to a single dimension with percentile as a display filter.
- **Cost volume levels** — `COST_VOLUME_LEVELS` is fixed; custom volumes would require schema and service changes.
- **Model limit** — 2–10 models enforced in both API and service; `MAX_MODELS = 10` in `analysis.service.ts`.
- **Preset merge semantics** — `resolvedIds = [...new Set([...modelIds, ...matchedIds])]`; user-provided IDs are merged with preset matches; order is modelIds first, then matchedIds.
- **Error codes** — API returns `VALIDATION_ERROR` for input issues, `INTERNAL_ERROR` for unexpected errors; `AnalysisValidationError` maps to 400.
- **No persistence** — Comparison results are not stored; each request recomputes from registry data.
