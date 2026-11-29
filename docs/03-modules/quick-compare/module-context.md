# Module: Quick Compare

## Responsibility

Run a **prompt-and-context bake-off** against the top N scored models in a category to find the optimal model for a prompt. Quick Compare is a sibling of Benchmarks inside a workspace — not a sidebar item and not a benchmark document. Catalog Compare stays a published-score spreadsheet.

Phase C ships **OpenRouter chat** inference via the Execution Plane when `FEATURE_OPENROUTER_QUICK_COMPARE` is on (legacy alias: `FEATURE_OPENROUTER_TRIALS`) and `OPENROUTER_API_KEY` is set. Tests and default local stay on mock (`metadata.mock_scenario` always wins).

## Public API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/orgs/:orgId/quick-compare/access` | auth | `{ enabled, canRead, canRun }` for tab gating |
| GET | `/api/orgs/:orgId/quick-compare/preview` | `quickCompare.read` | Top N snapshot (scoring; no job) |
| GET | `/api/orgs/:orgId/quick-compare` | `quickCompare.read` | List (`presetId` required) |
| POST | `/api/orgs/:orgId/quick-compare` | `quickCompare.run` | Create + submit → **202** |
| GET | `/api/orgs/:orgId/quick-compare/:matchId/estimate` | `quickCompare.read` | Credits + `sufficient` |
| GET | `/api/orgs/:orgId/quick-compare/:matchId` | `quickCompare.read` | Get + `syncFromBackend` if active |
| DELETE | `/api/orgs/:orgId/quick-compare/:matchId` | `quickCompare.run` | Cancel + refund |
| POST | `/api/orgs/:orgId/quick-compare/:matchId/winner` | `quickCompare.run` | Pick winner, optional shortlist |
| GET | `/api/admin/ops/quick-compare-jobs` | superadmin | Cross-tenant list |
| GET/POST | `/api/admin/ops/quick-compare-jobs/:id` | superadmin | Detail; `?action=cancel` |

Legacy `/api/orgs/:orgId/trials/*` and `/api/admin/ops/trial-jobs/*` re-export the same handlers.

All tenant routes return 403 `FEATURE_DISABLED` when `enableQuickCompare` is off. Submit returns 402 `INSUFFICIENT_CREDITS` when the org cannot pay.

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `quickCompares` | Tenant | One-shot jobs (`job_id` === `_id`) |
| `benchmarks` | Write shortlist | Winner → `shortlistedModelIds` / `modelIds` |

## Job shape

Create = run. Control Plane owns Mongo + credits; the Execution Plane runs inference. Polling is GET-driven `syncFromBackend` (same as benchmarks).

Live run categories: `text-generation`, `reasoning`, `code`, `structured-outputs`, `tools`. Embedding / rerank / STT / TTS / vision / image return `400 LIVE_CATEGORY_UNSUPPORTED`. Ranking/preview still works for every category.

Credits: `CREDIT_COSTS.quickCompareRun` (1 per model), reason `quick_compare`. Deduct on submit; refund on fail / cancel / orphan. Mixed per-model errors still **completed** — no partial refund.

## UI

| Path | Notes |
| --- | --- |
| `apps/control-plane/src/components/quick-compare/` | Workspace list, wizard, results (Svelte 5) |
| `/app/workspaces/:id/quick-compare` | Tab (before Benchmarks); legacy `/trials` redirects |

The new-match Prompt field will offer **Use a saved prompt** and **Save prompt** when [prompts](../prompts/module-context.md) ships. Context stays typed per run. Until then the field is a plain textarea.

## Flag / permissions

- Feature flag `enableQuickCompare`
- Permissions `quickCompare.read` / `quickCompare.run`
- Process env `FEATURE_OPENROUTER_QUICK_COMPARE` (EP) for live OpenRouter (legacy `FEATURE_OPENROUTER_TRIALS` accepted)

See [implementation-status.md](./implementation-status.md) and [model-scoring/module-context.md](../model-scoring/module-context.md).
