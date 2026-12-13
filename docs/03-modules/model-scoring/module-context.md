# Module: Model Scoring

## Responsibility

Computes a WiseStack **model score** for live `inferenceModels` so Quick Compare can pick the top N models in a category. Superadmins edit global weights and a per-model **manual boost** (additive 0–100) to pin a model to the top.

## Public API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/admin/scoring/profile` | superadmin | Weights, top N, recency half-life, categories |
| PUT | `/api/admin/scoring/profile` | superadmin | Save profile (weights must sum to 1) |
| POST | `/api/admin/scoring/recompute` | superadmin | Persist scores on all inference models |
| GET | `/api/admin/scoring/models` | superadmin | Paginated scored catalog (`q`, `category`, `provider`, `status`) |
| PATCH | `/api/admin/scoring/models` | superadmin | Set `manualBoost` for `inferenceId`, then recompute |
| GET | `/api/orgs/:orgId/quick-compare/preview` | `quickCompare.read` | Top N for category + optional providers |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `inferenceModels` | Write `scoring` | Persisted `computedScore`, `finalScore`, `manualBoost`, `categoryRanks` |
| `systemConfig` | Read/write key `modelScoring` | Global profile |

## Scoring formula

Scores are computed per capability category (the cohort). Each factor is scaled to 0–1 within the cohort:

| Factor | Weight (default) | Input | Scaling |
| --- | --- | --- | --- |
| Leaderboard scores (`bench`) | 0.40 | Category benchmark keys, e.g. MMLU-Pro, GPQA, LiveCodeBench, coding / math / agentic index | Percentile rank per key, then the mean of the keys the model has. Scale-free, so 0–1 and 0–100 benchmarks mix correctly. |
| General performance (`perf`) | 0.15 | Artificial Analysis Intelligence Index (`PERF_LEADERBOARD_KEY`) | Percentile rank. Never also a bench key: the formula drops it from bench keys even if a saved profile lists it. |
| Cost | 0.20 | OpenRouter input + output price per 1K | log10, clipped to the 5th–95th percentile, min-max. A free model (price explicitly 0 or `:free`) gets the best cost. Unknown price takes the median. |
| Context window | 0.15 | OpenRouter context length | log10, clipped to the 5th–95th percentile, min-max. Unknown takes the median. |
| Recency | 0.10 | Release date | `0.5 ^ (ageDays / halfLife)` (half-life 180 days). Unknown = 0.3. Not re-normalized. |

```
computedScore = clamp(0, 100,
  100 * (wBench*bench + wCost*(1 - cost) + wCtx*context + wPerf*perf + wRecency*recency)
  + evidence
)
finalScore = computedScore + manualBoost
```

**Missing quality data.** If a model has benchmarks but no Intelligence Index (or the reverse), the factor it has stands in for the missing one, so the quality share of the weight (0.55) is measured by whatever data exists. With neither, both take `MISSING_QUALITY_PRIOR` (0.25, the lower quartile): an unmeasured model ranks below typical measured models instead of looking average. `breakdown.coverage` records the share of quality factors with real data (0, 0.5 or 1); the Scoring tab shows it as the **Data** column and counts models with any benchmark data.

**Quick Compare evidence.** `model-scoring.evidence.ts` tallies `quickCompares` with a `winnerInferenceId`, per category, live runs only (mock runs are ignored). For each model: wins, expected wins by chance (sum of 1 / candidates) and compares. Lift = (wins + 2) / (expected + 2); `evidence = 10 * (lift - 1) / (lift + 1)` points, so a few compares move the score a little and the effect is capped at ±10.

**Benchmark sources.** Inference doc `leaderboardScores`, merged with the linked staged model's scores (Artificial Analysis sync), so a sync shows up in scores at the next recompute without re-promoting the model. OpenRouter provides the Intelligence, Coding and Agentic indexes; the Artificial Analysis connection adds MMLU-Pro, GPQA, HLE, LiveCodeBench, SciCode, IFBench, AIME, τ², Terminal-Bench and the math index.

**Artificial Analysis matching** (`artificial-analysis-ingest.ts`): exact keys first (normalized slug, without provider prefix, `:variant` suffix or date stamp), then an order-free token key (`claude-sonnet-4.5` ↔ `claude-4-5-sonnet`) used only when exactly one AA model has it. Staged models marked `dataQuality: "complete"` are still skipped, as in OpenRouter ingest.

Sort by `finalScore` desc, then boost, then cheaper, then newer.

## Are the scores real?

Yes, every input comes from ingested registry data; nothing is randomly generated or mocked. "Mock" in this area refers only to **Quick Compare runs**, which answer with the deterministic mock caller when `INFERENCE_MODE=mock` or a mock scenario is set, and call real providers otherwise.

### Status of the production plan (Dec 2026)

| Step | Status |
| --- | --- |
| 1. Coverage | **Done in code.** Better AA slug matching; staged AA scores feed scoring without re-promotion; coding/math/agentic indexes added to category keys; coverage shown on the Scoring tab. **Ops:** an Artificial Analysis connection with an API key must exist (Admin → Registry sources). The local dev `apps/control-plane/.env` has an empty `ARTIFICIAL_ANALYSIS_API_KEY`, which is why 484 of 564 dev models have no quality data. |
| 2. Confidence | **Done.** Missing quality = lower-quartile prior, not median; `coverage` stored per category. |
| 3. Normalize per key / count once | **Done.** Percentile per benchmark key; Intelligence Index is only the perf factor. |
| 4. Robust scaling | **Done.** Log price and context, 5th–95th percentile clip, free = cheapest. |
| 5. First-party signal | **Done for Quick Compare winners** (±10 points, live runs only). Benchmark run results are not used yet. |
| 6. Validation | **Not done.** Next: snapshot top N per profile version and compare against held-out winner picks before changing weights. |

Local dev comparison (text generation, Dec 2026): the old top 10 was nine frontier models ordered mostly by the double-counted index. The new top 10 mixes frontier models with strong cheap ones (e.g. Claude Haiku, DeepSeek Flash), and no model without quality data reaches it.

Remaining limits: quality still comes from public leaderboards, which measure general ability, not a customer's task; Quick Compare evidence is sparse until there are many live compares with picked winners.

## Invariants

- Only **promoted inference** models are scored. Staged-only models never appear in top N.
- `manualBoost` is additive after 0–100 computed score so 100 always outranks any computed score.
- Preview skips `deprecated` and `inactive` models.
- Registry refresh recomputes scores; failure is recorded on the job and does not fail ingest.
- Profile weights must be non-negative and sum to 1 (±0.001).

## Permissions

- Superadmin for all `/api/admin/scoring/*`
- `quickCompare.read` for tenant preview; gated by `enableQuickCompare`
- Live trial jobs: [`docs/03-modules/quick-compare/module-context.md`](../quick-compare/module-context.md)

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
- UC-1.13 (planned) — Engineer Quick Compares
