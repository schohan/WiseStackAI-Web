# Workspace glossary

Product and engineering terminology for **workspaces** in WiseStackAI.

## Workspace (scenario workspace)

A **workspace** is the org’s living record for one **application scenario**: requirements, shortlist, evaluation history, production model choice (`validatedSelection`), and optional **drift watch**.

- **Persistence:** `presets` collection document with non-empty `scenarioId`
- **Hub:** `/app/workspaces` — list workspaces; hub tabs for team-wide **evaluations**, **datasets**, **decisions**
- **Workspace shell:** `/app/workspaces/[workspaceId]` (overview), `/candidates`, `/evaluate`, `/saved`, `/evaluations`, `/datasets`, `/decisions`
- **Results (in workspace):** `/app/workspaces/[workspaceId]/evaluations/[evaluationId]`
- **Legacy:** `/app/find/*` redirects to `/app/workspaces/*`; `/app/evaluations`, `/app/datasets`, `/app/decisions` redirect to hub tabs
- **Not a workspace:** presets without `scenarioId` (legacy requirement-only profiles) — excluded from workspace lists and dashboard counts

See also: [ui-flow-for-evaluation.md](../03-modules/evaluation/ui-flow-for-evaluation.md).

## Hub library tabs

Team-scoped lists reachable from the workspaces hub without leaving the work zone:

| Tab | Query | Content |
| --- | --- | --- |
| My workspaces | (default) | Scenario workspace list |
| All evaluations | `?tab=evaluations` | `EvaluationManager` |
| All datasets | `?tab=datasets` | `DatasetManager` |
| All decisions | `?tab=decisions` | `DecisionHistory` |

## Workspace detail tabs

Inside a workspace: **Overview**, **Evaluations**, **Datasets**, **Decisions** (filtered by `presetId` where supported).

## Scenario

Catalog entry from `GET /api/orgs/:orgId/evaluation-scenarios` (~60 evaluation types). Starting a scenario creates or reopens a workspace for that `scenarioId`.

## Evaluation

Run stored in `evaluations`, linked via `presetId` (workspace id). Accepting a winner updates `validatedSelection` on the workspace.

## Progress stages

| Stage | Meaning |
| --- | --- |
| Discovering | No shortlist yet |
| Shortlisted | `shortlistedModelIds` set |
| Evaluated | `lastEvaluationId` set |
| Saved | `validatedSelection` set |
| Monitoring | Saved + `driftWatch.enabled` |

## Project (team container)

**Project** is a separate concept: team-scoped folder for presets, datasets, and evaluations (`projects` collection). Do not call projects “workspaces” in the UI.

## Code references

| Concept | Type / module |
| --- | --- |
| UI type | `ScenarioWorkspace` in `src/lib/find/types.ts` |
| Routes | `FIND_ROUTES` in `src/lib/find/routes.ts` |
| List filter | `listWorkspaces()` → presets with `scenarioId` |
| Stats | `computeWorkspaceStats()` in `src/lib/find/workspace-stats.ts` |
| Dashboard API | `stats.workspaces` on `GET /api/orgs/:orgId/dashboard` |
