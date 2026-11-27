# Module: Model Matcher

## Responsibility

Run a **prompt-and-context bake-off** against the top N scored models in a category to find the optimal model for a prompt. Model Matcher is a sibling of Evaluations inside a workspace — not a sidebar item and not an evaluation document. Catalog Compare stays a published-score spreadsheet.

Phase C ships **OpenRouter chat** inference via the Execution Plane when `FEATURE_OPENROUTER_MODEL_MATCHER` is on (legacy alias: `FEATURE_OPENROUTER_TRIALS`) and `OPENROUTER_API_KEY` is set. Tests and default local stay on mock (`metadata.mock_scenario` always wins).

## Public API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/orgs/:orgId/model-matcher/access` | auth | `{ enabled, canRead, canRun }` for tab gating |
| GET | `/api/orgs/:orgId/model-matcher/preview` | `modelMatcher.read` | Top N snapshot (scoring; no job) |
| GET | `/api/orgs/:orgId/model-matcher` | `modelMatcher.read` | List (`presetId` required) |
| POST | `/api/orgs/:orgId/model-matcher` | `modelMatcher.run` | Create + submit → **202** |
| GET | `/api/orgs/:orgId/model-matcher/:matchId/estimate` | `modelMatcher.read` | Credits + `sufficient` |
| GET | `/api/orgs/:orgId/model-matcher/:matchId` | `modelMatcher.read` | Get + `syncFromBackend` if active |
| DELETE | `/api/orgs/:orgId/model-matcher/:matchId` | `modelMatcher.run` | Cancel + refund |
| POST | `/api/orgs/:orgId/model-matcher/:matchId/winner` | `modelMatcher.run` | Pick winner, optional shortlist |
| GET | `/api/admin/ops/model-matcher-jobs` | superadmin | Cross-tenant list |
| GET/POST | `/api/admin/ops/model-matcher-jobs/:id` | superadmin | Detail; `?action=cancel` |

Legacy `/api/orgs/:orgId/trials/*` and `/api/admin/ops/trial-jobs/*` re-export the same handlers.

All tenant routes return 403 `FEATURE_DISABLED` when `enableModelMatcher` is off. Submit returns 402 `INSUFFICIENT_CREDITS` when the org cannot pay.

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `modelMatchers` | Tenant | One-shot jobs (`job_id` === `_id`) |
| `evaluations` | Write shortlist | Winner → `shortlistedModelIds` / `modelIds` |

## Job shape

Create = run. Control Plane owns Mongo + credits; the Execution Plane runs inference. Polling is GET-driven `syncFromBackend` (same as evaluations).

Live run categories: `text-generation`, `reasoning`, `code`, `structured-outputs`, `tools`. Embedding / rerank / STT / TTS / vision / image return `400 LIVE_CATEGORY_UNSUPPORTED`. Ranking/preview still works for every category.

Credits: `CREDIT_COSTS.modelMatcherRun` (1 per model), reason `model_matcher`. Deduct on submit; refund on fail / cancel / orphan. Mixed per-model errors still **completed** — no partial refund.

## UI

| Path | Notes |
| --- | --- |
| `apps/control-plane/src/components/model-matcher/` | Workspace list, wizard, results (Svelte 5) |
| `/app/workspaces/:id/model-matcher` | Tab (before Evaluations); legacy `/trials` redirects |

The new-match Prompt field will offer **Use a saved prompt** and **Save prompt** when [prompts](../prompts/module-context.md) ships. Context stays typed per run. Until then the field is a plain textarea.

## Flag / permissions

- Feature flag `enableModelMatcher`
- Permissions `modelMatcher.read` / `modelMatcher.run`
- Process env `FEATURE_OPENROUTER_MODEL_MATCHER` (EP) for live OpenRouter (legacy `FEATURE_OPENROUTER_TRIALS` accepted)

See [implementation-status.md](./implementation-status.md) and [model-scoring/module-context.md](../model-scoring/module-context.md).
