# Workflow: Quick Compare

## Trigger and actor

A tenant member with `quickCompare.run` starts a match. Readers with `quickCompare.read` list results and open a run.

## Steps

1. Check `enableQuickCompare` and the permission.
2. Rank candidates from catalog scores and the request filters.
3. Persist a `quickCompares` job and, when the OpenRouter flag is on, submit a live run through the backend client.
4. Store judgments and the winner on the same document.

## Invariants

- One document is one job. `job_id` equals `_id`.
- The workflow is org- and project-scoped. Each match stores a `projectId` and an optional `scenarioId` (null means General).
- Pairwise ranking (Elo and win-loss) is computed from stored judgments on the latest run.
- A rerun keeps each finished attempt, including that attempt's models and outputs.
- The winner may be any successful model from any finished run.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/quick-compare` | List matches |
| POST | `/api/orgs/:orgId/quick-compare` | Start a match |
| POST | `/api/orgs/:orgId/quick-compare/preview` | Rank without a live run |
| GET | `/api/admin/ops/quick-compare-jobs` | Superadmin job list |

Project UI: `/app/projects/:projectId/shortlist`.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/quick-compare/workflows/quick-compare/quick-compare.service.ts` | Create, judge, set winner |
| `apps/control-plane/src/lib/features/quick-compare/workflows/quick-compare/quick-compare.schema.ts` | `quickCompares` document |
| `apps/control-plane/src/lib/features/quick-compare/workflows/quick-compare/quick-compare-http.ts` | Auth and permission wrapper for routes |
| `apps/control-plane/src/lib/features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking.ts` | Elo and win-loss |
| `apps/control-plane/src/lib/modules/model-run/` | Runs the models for a job, mock or live. A platform module shared with Quick Prompt |
| `apps/control-plane/src/components/quick-compare/` | Wizard and results. Stay under `apps/control-plane/src/components/` |
