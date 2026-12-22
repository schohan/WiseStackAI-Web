# Module: Recommendation Engine

## Purpose

Three-tier model recommendations: **Performance** (highest quality), **Budget** (lowest cost) and
**Balanced** (best quality per dollar). There are two producers, and they store results in different
places.

## What it does

### Project match (before any benchmark)

`RecommendationService.getRecommendations` matches the project against the registry
(`ProjectService.matchProjectToModels`), loads the matched models and providers, and calls the pure
function `generateRecommendations` in `lib/modules/recommendation-engine/recommendation.engine.ts`:

- Hard filters: project compliance (HIPAA, GDPR, SOC 2, data residency) and `minContextWindow`.
- Performance: highest aggregate public leaderboard score. Budget: lowest projected cost per request
  (or list price per 1k tokens without a workload profile) among models that meet `minPerformance`.
  Balanced: best leaderboard score per dollar.
- One qualifying model gives one recommendation that says so. None gives an empty list with
  `unsatisfiedConstraints`.
- Deterministic: same inputs, same picks.

The result is upserted as one `recommendationSets` document per project (audit
`recommendation.generate`). Selecting a tier (`selectRecommendation`) runs the cost guardrail check,
stores `selectedTier`, `selectedBy`, `selectedAt` and any guardrail `overrideReason`, and audits
`recommendation.select`.

### Benchmark (after a run)

`BenchmarkService.generateBenchmarkRecommendations`
(`lib/features/benchmarks/workflows/runs/benchmark.service.ts`) runs when a benchmark completes. It
ranks the models from the run by measured quality and observed run cost, after removing models that
fail compliance or org model access, self-judged models, and models over the benchmark's latency or
budget limits. It prices at the cheapest allowed host when the org has a hosting list. The
`Recommendation[]` is saved on the benchmark document (`benchmarks.recommendations`), not in
`recommendationSets`. See [benchmarks](../features/benchmarks.md).

### Economics (both producers)

Each `Recommendation` carries `observedTestRunCostUsd` (benchmark only) and, when the project or team
has a workload profile, `projectedCostPerRequestUsd`, `projectedMonthlyCostUsd` and
`projectedAnnualCostUsd` from the FinOps cost domain. They are worked out when the run finishes; submitting a pick
replaces its figures with ones from the current workload plan and registry price. `projectedMonthlyCost` is a deprecated alias,
set only when a projection exists.

## Access

| Method | Route | Permission |
| --- | --- | --- |
| GET | `/api/orgs/[orgId]/projects/[projectId]/recommendations` | `project.read` (generates and saves a fresh set) |
| POST | `/api/orgs/[orgId]/projects/[projectId]/recommendations` | `benchmark.run` (body `{ tier, reason? }`) |
| POST | `/api/orgs/[orgId]/benchmarks/[benchmarkId]/recommendations/select` | `benchmark.run` |

Approving a recommended model as the project's model goes through
`.../projects/[projectId]/accept-benchmark` and `.../benchmarks/[benchmarkId]/approve-model`.

## Data

`recommendationSets` (`RecommendationSetDocument`):

```
{ _id, organizationId, projectId, projectName, generatedAt,
  recommendations: Recommendation[], metadata: { totalModelsConsidered, modelsExcluded, unsatisfiedConstraints? },
  selectedTier?, selectedBy?, selectedAt?, selectionReason?, overrideReason?, createdAt, updatedAt }
```

`Recommendation`: `tier` (`performance | budget | balanced`, or `manual` for a model approved
without a benchmark), model and provider ids and names, cost fields above, `performanceScores`,
`complianceStatus`, `latencyEstimates` (p50/p95/p99), `rationale`.

## Code map

| File | Role |
| --- | --- |
| `lib/modules/recommendation-engine/recommendation.schema.ts` | Types, tiers, errors |
| `lib/modules/recommendation-engine/recommendation.engine.ts` | Project-match ranking (pure) |
| `lib/modules/recommendation-engine/recommendation.service.ts` | Generate, persist, select, audit |
| `lib/modules/recommendation-engine/recommendation.repository.ts` | `recommendationSets` access |
| `pages/api/orgs/[orgId]/projects/[projectId]/recommendations.ts` | Project routes |
