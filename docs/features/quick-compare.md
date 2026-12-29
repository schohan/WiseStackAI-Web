# Feature: Quick Compare

## Purpose

Runs one prompt (plus optional context and attachment) against the top N scored models for a category, inside a
project, so a team can read the answers side by side, judge them, and pick a winner. It is the project's
**Model Comparison** tab, which also lists the project's dataset tests.

Non-goals:

- Catalog ranking is [model scoring](model-scoring.md). Quick Compare reads its preview and feeds winners back as
  evidence.
- Full dataset evaluation is [benchmarks](benchmarks.md). A winner can be added to a benchmark shortlist.
- Calling models is the shared platform module `lib/modules/model-run/` (also used by Quick Prompt).
- Saved prompts belong to the prompts module (`lib/modules/prompts/`).

## Workflows

### Run a comparison

Trigger: a member with `quickCompare.run` submits the wizard at `/app/projects/[projectId]/compare/new`
(`POST /api/orgs/[orgId]/quick-compare`, returns 202).

Steps:

1. Check `enableQuickCompare` and the permission (`quick-compare-http.ts`).
2. Resolve the category and pick models from the scoring preview, or take the models the member chose. The prompt is
   typed or picked from a saved prompt (`promptTemplateId`, resolved with `PromptTemplateService.resolveForRun`).
3. Insert the `quickCompares` document, then deduct `CREDIT_COSTS.quickCompareRun` per model (reason
   `quick_compare`). When the org cannot pay, the comparison is marked failed and the route returns 402
   `INSUFFICIENT_CREDITS`.
4. `enqueueRun` queues a `quick_compare` job in `jobQueue` (one active job per comparison, `maxAttempts: 2`). The job
   carries ids and the prompt, not provider keys.
5. A worker runs `quick-compare-job.ts`: each model gets the prompt through `runModels`, and each result is written
   back with `recordRunUpdate`. The page follows progress over SSE (`GET [matchId]/events`), which re-reads MongoDB
   so it works across replicas.
6. A comparison that has gone quiet is reconciled with its queue job on read (`reconcileWithJob`).

Invariants:

- Live vs mock is `INFERENCE_MODE` (`lib/config.ts`): `live` calls providers, `mock` uses the deterministic mock
  caller. A request that names a mock scenario is always mock.
- Live keys are resolved per call in the worker (`resolveInferenceCredentials`; see
  [model ingestion](model-ingestion.md)).
- Live runs support `live-run-categories.ts` (text generation, reasoning, code, structured outputs, tools,
  text-to-image). Other categories return 400 `LIVE_CATEGORY_UNSUPPORTED`; preview still works for them.
- Credits are refunded on failure, cancel or orphaned job. A run where some models errored still completes, with no
  partial refund.
- Each comparison stores `projectId` and an optional `scenarioId` (null means General).

### Judge, pick a winner, rerun

- `POST [matchId]/judgments` records pairwise judgments; Elo and win-loss are computed from the latest run's
  judgments (`quick-compare-preference-ranking.ts`).
- `POST [matchId]/winner` picks a winner from any successful model in any finished run, and optionally adds it to a
  benchmark shortlist (`benchmarkId`). Live winners become scoring evidence.
- `POST [matchId]/must-haves` with `{ maxAvgLatencyMs, perRequestUsd }` sets the limits on speed and cost; null is no limit. `POST` to create a comparison takes the same as `mustHaves`.
- `POST [matchId]/finalist` with `{ inferenceId, finalist }` keeps a model that answered as a finalist, or drops it.
- `POST [matchId]/rerun` starts a new run and keeps every finished attempt with its models and outputs.
- `POST [matchId]/save-case` saves the prompt and answer as a golden dataset case (needs `dataset.create`).
- `POST [matchId]/lifecycle` with `action` `archive`, `restore` or `delete`.
- `DELETE [matchId]` cancels a running comparison and refunds its credits.

### After a choice

The results page opens with an outcome card: the chosen model, its benchmark, approval and watches, and one button for
the next step. From there a member can test the finalists on a dataset without leaving the page, finalize it without a benchmark, or submit it for approval where the organization requires that (with a reason
and a workload estimate; see [FinOps](finops.md)), or watch it (see [drift](drift.md)). Details:
`docs/runbooks/06-projects-and-quick-compare.md`.

### Estimate and preview

- `GET estimate?category=` or `?count=` and `GET [matchId]/estimate` return credits and `sufficient`.
- `GET preview` returns the scoring top N (see [model scoring](model-scoring.md)).
- `GET access` returns `{ enabled, canRead, canRun }` for tab gating.

## Access

| Check | Routes |
| --- | --- |
| `quickCompare.read` | list, get, events, estimate, preview |
| `quickCompare.run` | create, judgments, winner, rerun, lifecycle, `DELETE [matchId]` |
| `dataset.create` | `save-case` |
| Flag `enableQuickCompare` | Every tenant route (403 `FEATURE_DISABLED` when off). On for every plan by default. |
| `requireSuperadmin` | `pages/api/admin/ops/quick-compare-jobs/` |

## Data

Written: `quickCompares` (one document per comparison: prompt, models, runs, outputs, judgments, winner, status,
credits), the `quick_compare` entry in `jobQueue`, the credit ledger (through billing), `benchmarks` shortlist (on
winner), golden dataset versions (on save-case).

Read: `inferenceModels` (candidates and scores), prompt templates, project and scenario.

## Config and flags

| Key | Effect |
| --- | --- |
| Flag `enableQuickCompare` | Off hides the stage and refuses all tenant routes. |
| `INFERENCE_MODE` | `live` or `mock`, as above. Defaults to `live` in production, `mock` elsewhere. |
| `OPENROUTER_API_KEY` | Fallback live key when no provider source key is stored. |

`FEATURE_OPENROUTER_QUICK_COMPARE` is not read by Quick Compare. Only `lib/features/examples/example-live.ts` reads
it (for example generation), and `lib/legacy-env.ts` refuses the old `FEATURE_OPENROUTER_TRIALS` name at startup.

## Operations

- Platform Ops lists jobs at `GET /api/admin/ops/quick-compare-jobs`.
- Admin cancel: `POST /api/admin/ops/quick-compare-jobs/[jobId]?action=cancel` cancels the comparison's queue job;
  a running worker stops within seconds and credits are refunded. Any other `action` returns 400.
- Runbook: `docs/runbooks/06-projects-and-quick-compare.md`.

## Code map

| Path | Role |
| --- | --- |
| `lib/features/quick-compare/workflows/quick-compare/quick-compare.service.ts` | Create, enqueue, rerun, judge, winner, cancel, refund |
| `lib/features/quick-compare/workflows/quick-compare/quick-compare-job.ts` | `quick_compare` queue handler |
| `lib/features/quick-compare/workflows/quick-compare/quick-compare.schema.ts` | `quickCompares` document and errors |
| `lib/features/quick-compare/workflows/quick-compare/quick-compare-http.ts` | Auth, flag and error mapping for routes |
| `lib/features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking.ts` | Elo and win-loss |
| `lib/features/quick-compare/workflows/quick-compare/save-as-case.ts` | Save as golden dataset case |
| `lib/modules/model-run/` | Live and mock model calls |
| `pages/api/orgs/[orgId]/quick-compare/` | Tenant routes |
| `pages/app/projects/[projectId]/compare/` | New and result pages (`shortlist/` redirects old links) |
| `lib/comparison-outcome.ts` | Rules for the outcome card: approval status, watches, next step |
| `lib/comparison-dataset-test.ts` | Rules for the Dataset test tab: models offered, prompt carried over, how tests read |
| `components/quick-compare/` | Wizard, prompt picker, results |

## Not built

- Live runs for embedding, reranking, speech, vision and video categories.
- Saving a new prompt from the wizard (it can only pick an existing saved prompt).
