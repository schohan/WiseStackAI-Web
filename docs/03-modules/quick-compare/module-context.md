# Module: Quick Compare

## Responsibility

Run a **prompt-and-context bake-off** against the top N scored models in a category to find the optimal model for a prompt. Quick Compare is a sibling of Benchmarks inside a project (the Shortlist stage) — not a sidebar item and not a benchmark document. Catalog Compare stays a published-score spreadsheet.

Runs call each model live through the platform provider connection for its provider (`resolveInferenceCredentials`), in the TypeScript worker. With `INFERENCE_MODE=mock`, or when a request sets a mock scenario, the worker answers with the deterministic mock caller instead; a mock scenario always wins.

## Public API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/orgs/:orgId/quick-compare/access` | auth | `{ enabled, canRead, canRun }` for tab gating |
| GET | `/api/orgs/:orgId/quick-compare/preview` | `quickCompare.read` | Top N snapshot (scoring; no job) |
| GET | `/api/orgs/:orgId/quick-compare` | `quickCompare.read` | List (`projectId` required) |
| POST | `/api/orgs/:orgId/quick-compare` | `quickCompare.run` | Create + submit → **202** |
| GET | `/api/orgs/:orgId/quick-compare/:matchId/estimate` | `quickCompare.read` | Credits + `sufficient` |
| GET | `/api/orgs/:orgId/quick-compare/:matchId` | `quickCompare.read` | Get; a match gone quiet runs `reconcileWithJob` |
| DELETE | `/api/orgs/:orgId/quick-compare/:matchId` | `quickCompare.run` | Cancel + refund |
| POST | `/api/orgs/:orgId/quick-compare/:matchId/winner` | `quickCompare.run` | Pick winner, optional shortlist |
| GET | `/api/admin/ops/quick-compare-jobs` | superadmin | Cross-tenant list |
| GET/POST | `/api/admin/ops/quick-compare-jobs/:id` | superadmin | Detail; `?action=cancel` |

`enableQuickCompare` is on for every plan by default. All tenant routes return 403 `FEATURE_DISABLED` only when a superadmin turns it off. Submit returns 402 `INSUFFICIENT_CREDITS` when the org cannot pay.

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `quickCompares` | Tenant | One-shot jobs (`job_id` === `_id`) |
| `benchmarks` | Write shortlist | Winner → `shortlistedModelIds` / `modelIds` |

## Job shape

Create = run. The web app records the comparison, deducts credits and queues a `quick_compare` job in `jobQueue`; a worker claims it, calls the models and writes each answer to the comparison. The page follows progress over SSE (`GET .../quick-compare/:matchId/events`), which re-reads MongoDB so it works across replicas.

Live run categories: `text-generation`, `reasoning`, `code`, `structured-outputs`, `tools`. Embedding / rerank / STT / TTS / vision / image return `400 LIVE_CATEGORY_UNSUPPORTED`. Ranking/preview still works for every category.

Credits: `CREDIT_COSTS.quickCompareRun` (1 per model), reason `quick_compare`. Deduct on submit; refund on fail / cancel / orphan. Mixed per-model errors still **completed** — no partial refund.

## UI

| Path | Notes |
| --- | --- |
| `apps/control-plane/src/components/quick-compare/` | Project list, wizard, results (Svelte 5) |
| `/app/projects/:id/shortlist` | Shortlist stage (before Benchmark) |

The new-match Prompt field will offer **Use a saved prompt** and **Save prompt** when [prompts](../prompts/module-context.md) ships. Context stays typed per run. Until then the field is a plain textarea.

## Flag / permissions

- Feature flag `enableQuickCompare`
- Permissions `quickCompare.read` / `quickCompare.run`
- Process env `FEATURE_OPENROUTER_QUICK_COMPARE` (EP) for live OpenRouter (legacy `FEATURE_OPENROUTER_TRIALS` accepted)

See [implementation-status.md](./implementation-status.md) and [model-scoring/module-context.md](../model-scoring/module-context.md).
