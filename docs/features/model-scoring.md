# Feature: Model scoring

## Purpose

Computes a 0–100 score for every live catalog model, per capability category, and stores it on the inference
document. Quick Compare uses it to pick the top N models for a category.

Non-goals:

- Ingesting catalog rows is [model ingestion](model-ingestion.md). It calls recompute at the end of a refresh.
- Running prompts against models is [Quick Compare](quick-compare.md). Scoring only ranks the catalog.

## Workflows

### Recompute scores

Trigger: a registry refresh finishes, a superadmin clicks Recompute (`POST /api/admin/scoring/recompute`), or a
superadmin sets a manual boost (which recomputes). Saving the profile does not recompute by itself.

Steps:

1. Load the profile from `systemConfig` key `modelScoring` (built-in `DEFAULT_SCORING_PROFILE` when unset).
2. Turn each `inferenceModels` document into a scoring subject (`model-scoring.extract.ts`). Benchmark scores are the
   inference row's `leaderboardScores` merged with its linked staged row, so an Artificial Analysis sync counts at the
   next recompute without re-promoting.
3. Tally Quick Compare evidence (`model-scoring.evidence.ts`): winners from live runs only, per category.
4. Rank each category cohort with the pure formula (`model-scoring.formula.ts`) and write `scoring` on each document.
5. Audit `model.score_recompute` (and `model.score_boost` for a boost).

Formula (defaults; weights live in the profile):

| Factor | Weight | Input and scaling |
| --- | --- | --- |
| Leaderboard (`bench`) | 0.40 | Category benchmark keys, percentile-ranked per key, then averaged |
| General performance | 0.15 | Artificial Analysis Intelligence Index (`PERF_LEADERBOARD_KEY`), percentile; never also a bench key |
| Cost | 0.20 | Input + output price per 1K, log10, clipped to 5th–95th percentile; free is cheapest; unknown is median |
| Context window | 0.15 | log10, clipped to 5th–95th percentile; unknown is median |
| Recency | 0.10 | `0.5 ^ (ageDays / halfLife)`, half-life 180 days; unknown is 0.3 |

`computedScore = clamp(0, 100, 100 × weighted sum + evidence)`; `finalScore = computedScore + manualBoost`.
Ties sort by boost, then cheaper, then newer.

- Missing quality data: if a model has only benchmarks or only the Intelligence Index, the one it has stands in for
  the other. With neither, both use `MISSING_QUALITY_PRIOR` (0.25). `breakdown.coverage` (0, 0.5, 1) shows as the
  Data column on the Scoring tab.
- Evidence: lift = (wins + 2) / (expected + 2), mapped to at most ±10 points (`EVIDENCE_MAX_POINTS`).
- Signal sources: OpenRouter's model list carries the Artificial Analysis Intelligence, Coding and Agentic indexes
  (`leaderboardScoresFromOpenRouterModel` in `openrouter-ingest.ts`). An Artificial Analysis source adds MMLU-Pro,
  GPQA, LiveCodeBench and the other per-benchmark scores.

Invariants:

- Only promoted inference models are scored; staged-only rows never appear in a top N.
- `manualBoost` is 0–100 and additive, so a boost of 100 outranks any computed score.
- Profile weights are non-negative and sum to 1 (±0.001); saving bumps the profile `version`.
- A recompute failure during a refresh is appended to the refresh's `stats.errors` and does not fail the refresh.

### Preview top N

Trigger: the Quick Compare wizard calls `GET /api/orgs/[orgId]/quick-compare/preview?category=&provider=&topN=`.
It returns the top N by `finalScore` and skips `deprecated` and `inactive` models. No job and no credits.

### Tune the profile

Trigger: a superadmin opens the Scoring tab of `/app/admin/registry`.

- `GET` / `PUT /api/admin/scoring/profile`: weights, top N, recency half-life, per-category benchmark keys.
- `GET /api/admin/scoring/models`: paginated scored list (`q`, `category`, `provider`, `status`).
- `PATCH /api/admin/scoring/models`: set `manualBoost` for an `inferenceId`, then recompute.

## Access

| Check | Routes |
| --- | --- |
| `requireSuperadmin` | `pages/api/admin/scoring/` |
| `quickCompare.read` and flag `enableQuickCompare` | `pages/api/orgs/[orgId]/quick-compare/preview.ts` |

## Data

Written: `inferenceModels.scoring` (`computedScore`, `finalScore`, `manualBoost`, `categoryRanks`, breakdown). The
rest of the document belongs to model registry. `systemConfig` key `modelScoring` holds the profile.

Read: `inferenceModels`, `stagedModels` (linked benchmark scores), `quickCompares` (winners).

## Config and flags

`systemConfig` key `modelScoring` (optional). No env var. The preview route is gated by `enableQuickCompare`.

## Operations

No schedule of its own; recompute runs inside the registry refresh worker or the admin request. Nothing to cancel.

## Code map

| Path | Role |
| --- | --- |
| `lib/features/model-scoring/workflows/scoring/model-scoring.schema.ts` | Profile, categories, constants, stored shape |
| `lib/features/model-scoring/workflows/scoring/model-scoring.formula.ts` | Pure ranking |
| `lib/features/model-scoring/workflows/scoring/model-scoring.extract.ts` | Inference document to scoring subject |
| `lib/features/model-scoring/workflows/scoring/model-scoring.evidence.ts` | Quick Compare winner evidence |
| `lib/features/model-scoring/workflows/scoring/model-scoring.service.ts` | Profile, recompute, list, boost, preview |
| `pages/api/admin/scoring/` | Superadmin routes |
| `components/admin/AdminScoringPanel.svelte` | Scoring tab |

## Not built

- Using benchmark run results as a scoring signal (only Quick Compare winners count).
- Validating weight changes against held-out winner picks before a profile is saved.
