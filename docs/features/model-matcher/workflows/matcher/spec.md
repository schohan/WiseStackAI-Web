# Workflow: Matcher

## Trigger and actor

A tenant member with `modelMatcher.run` starts a match. Readers with `modelMatcher.read` list results and open a run.

## Steps

1. Check `enableModelMatcher` and the permission.
2. Rank candidates from catalog scores and the request filters.
3. Persist a `modelMatchers` job and, when the OpenRouter flag is on, submit a live run through the backend client.
4. Store judgments and the winner on the same document.

## Invariants

- One document is one job. `job_id` equals `_id`.
- The workflow is org- and workspace-scoped.
- Pairwise ranking (Elo and win-loss) is computed from stored judgments on the latest run.
- A rerun keeps each finished attempt, including that attempt's models and outputs.
- The winner may be any successful model from any finished run.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/model-matcher` | List matches |
| POST | `/api/orgs/:orgId/model-matcher` | Start a match |
| POST | `/api/orgs/:orgId/model-matcher/preview` | Rank without a live run |
| GET | `/api/admin/ops/model-matcher-jobs` | Superadmin job list |

Workspace UI: `/app/workspaces/:workspaceId/model-matcher`.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/model-matcher/workflows/matcher/model-matcher.service.ts` | Create, judge, set winner |
| `apps/control-plane/src/lib/features/model-matcher/workflows/matcher/model-matcher.schema.ts` | `modelMatchers` document |
| `apps/control-plane/src/lib/features/model-matcher/workflows/matcher/model-matcher-http.ts` | Auth and permission wrapper for routes |
| `apps/control-plane/src/lib/features/model-matcher/workflows/matcher/matcher-preference-ranking.ts` | Elo and win-loss |
| `apps/control-plane/src/lib/modules/model-matcher-backend-client/` | Execution Plane client. Stays a platform module |
| `apps/control-plane/src/components/model-matcher/` | Wizard and results. Stay under `apps/control-plane/src/components/` |
