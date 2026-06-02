# Workspace glossary

Product and engineering terminology for **workspaces** in WiseStackAI.

## Workspace (scenario workspace)

A **workspace** is the org’s living record for one **application scenario**: requirements, **model selection** (`shortlistedModelIds`), **evaluations** (and their runs/results), production model choice (`validatedSelection`), decision history, and optional **drift watch**. A workspace acts like a project: it **contains** one or more evaluations and attached data.

- **Persistence:** `presets` collection document with non-empty `scenarioId`
- **Hub (master-detail):** `/app/workspaces` — a **workspace-only** list. Selecting a workspace opens its details (Overview, Evaluations, Decisions) inline on the same page. The hub has **no** evaluations/decisions library tabs anymore — workspaces contain those.
  - `?filter=in_progress|all|saved` — workspace list filter
  - `?workspace=<workspaceId>` — deep-links the selected workspace in the detail panel
- **Workspace shell:** `/app/workspaces/[workspaceId]` (overview), `/candidates`, `/evaluate`, `/saved`, `/evaluations`, `/datasets`, `/decisions`
- **Results (in workspace):** `/app/workspaces/[workspaceId]/evaluations/[evaluationId]`
- **Datasets (top-level / reusable):** `/app/datasets` is its **own sidebar item** — golden datasets are shared/reusable across workspaces and are not nested under a single workspace. A workspace may still attach data (its `canonicalDataset` and a workspace-scoped `/app/workspaces/[id]/datasets` view).
- **Removed routes:** `/app/evaluations` (list) and `/app/decisions` no longer exist (return 404) — reach evaluations and decisions inside a workspace. The deep link `/app/evaluations/[evaluationId]` is retained and redirects to the workspace-scoped results when a `workspaceId`/`presetId` is present.
- **Legacy:** `/app/find/*` redirects to `/app/workspaces/*`.
- **Not a workspace:** presets without `scenarioId` (legacy requirement-only profiles) — excluded from workspace lists and dashboard counts

See also: [ui-flow-for-evaluation.md](../03-modules/evaluation/ui-flow-for-evaluation.md).

## Hub layout (master-detail)

`/app/workspaces` is split into a list (left) and a detail panel (right):

| Pane | Content |
| --- | --- |
| Workspace list (`WorkspaceListPanel`, selectable) | Scenario workspace list with `in_progress` / `all` / `saved` filters |
| Detail panel (`WorkspaceDetailPanel`) | For the selected workspace: **Overview** (`WorkspaceContextHeader` + `WorkspaceStatusRail`), **Evaluations** (`EvaluationManager` scoped by `presetId`), **Decisions** (`DecisionHistory` scoped by `presetId`), plus an **Open workspace** link into the full journey |

Datasets are **not** a hub tab — they live at top level under `/app/datasets` (`DatasetManager`).

## Workspace detail tabs

Inside a workspace (`/app/workspaces/[id]/*`): **Overview**, **Evaluations**, **Datasets**, **Decisions** (filtered by `presetId` where supported).

## Scenario

Catalog entry from `GET /api/orgs/:orgId/evaluation-scenarios` (~60 evaluation types). **New workspace** (`/app/workspaces/new`) creates a preset with a user-chosen **display name** and a stable MongoDB **`_id`** (used in URLs and as `presetId` on evaluations). Multiple workspaces may reference the same `scenarioId`; renaming the display name does not change `_id` or break links.

## Evaluation

Run stored in `evaluations`, linked via `presetId` (workspace id). Accepting a winner updates `validatedSelection` on the workspace.

## Progress stages

| Stage | Meaning |
| --- | --- |
| Discovering | No models selected yet |
| Models selected | `shortlistedModelIds` set |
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
