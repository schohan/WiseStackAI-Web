# Module: Model Scoring

## Responsibility

Computes a WiseStack **model score** for live `inferenceModels` so Model Matcher can pick the top N models in a category. Superadmins edit global weights and a per-model **manual boost** (additive 0–100) to pin a model to the top.

## Public API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/admin/scoring/profile` | superadmin | Weights, top N, recency half-life, categories |
| PUT | `/api/admin/scoring/profile` | superadmin | Save profile (weights must sum to 1) |
| POST | `/api/admin/scoring/recompute` | superadmin | Persist scores on all inference models |
| GET | `/api/admin/scoring/models` | superadmin | Paginated scored catalog (`q`, `category`, `provider`, `status`) |
| PATCH | `/api/admin/scoring/models` | superadmin | Set `manualBoost` for `inferenceId`, then recompute |
| GET | `/api/orgs/:orgId/model-matcher/preview` | `modelMatcher.read` | Top N for category + optional providers |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `inferenceModels` | Write `scoring` | Persisted `computedScore`, `finalScore`, `manualBoost`, `categoryRanks` |
| `systemConfig` | Read/write key `modelScoring` | Global profile |

## Scoring formula

```
computedScore = 100 * (
  wBench * benchNorm +
  wCost * (1 - costNorm) +
  wCtx * contextNorm +
  wPerf * generalPerfNorm +
  wRecency * recencyNorm
)
finalScore = computedScore + manualBoost
```

Default weights: benches 0.40, cost 0.20, context 0.15, general performance 0.15, recency 0.10. Recency exponential decay (half-life 180 days); unknown release date = 0.3. Missing factors use the category-cohort median. Sort by `finalScore` desc, then cheaper, then newer.

## Invariants

- Only **promoted inference** models are scored. Staged-only models never appear in top N.
- `manualBoost` is additive after 0–100 computed score so 100 always outranks any computed score.
- Preview skips `deprecated` and `inactive` models.
- Registry refresh recomputes scores; failure is recorded on the job and does not fail ingest.
- Profile weights must be non-negative and sum to 1 (±0.001).

## Permissions

- Superadmin for all `/api/admin/scoring/*`
- `modelMatcher.read` for tenant preview; gated by `enableModelMatcher`
- Live trial jobs: [`docs/03-modules/model-matcher/module-context.md`](../model-matcher/module-context.md)

## Key files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/model-scoring.schema.ts` | Profile, categories, persisted scoring shape |
| `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/model-scoring.formula.ts` | Pure ranking |
| `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/model-scoring.extract.ts` | Inference doc → scoring subject |
| `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/model-scoring.service.ts` | Persist, preview, boost |
| `apps/control-plane/src/components/admin/AdminScoringPanel.svelte` | Superadmin Scoring tab |

## Application use cases

- UC-0.7 (planned) — Superadmin scoring weights and boosts
- UC-1.13 (planned) — Engineer model matchers
