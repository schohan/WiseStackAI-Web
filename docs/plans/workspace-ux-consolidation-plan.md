# Workspace UX consolidation — execution checklist

**Status:** Superseded by IA v3 (master-detail) — see `docs/plans/workspace-master-detail-plan.md`.  
**Plan reference:** workspace-centric UX (sidebar + hub tabs + registry collections merge)

> **IA v3 (2026, master-detail):** The hub library tabs from Phase 2 were removed.
> `/app/workspaces` is now a **workspace-only master-detail** view (list + inline
> `WorkspaceDetailPanel` with Overview / Evaluations / Decisions, deep-linked via
> `?workspace=<id>`). Evaluations and decisions live **inside** a workspace. **Datasets
> are promoted to a top-level, reusable sidebar item** at `/app/datasets`.
> `/app/evaluations` (list) and `/app/decisions` were removed (404); the `/app/find/*`
> and `/app/evaluations/[id]` redirects remain.

## Phases

- [x] Phase 1: Slim sidebar; redirects for `/app/datasets`, `/app/evaluations`, `/app/decisions`, `/app/collections`
- [x] Phase 2: Workspaces hub tabs (`?tab=evaluations|datasets|decisions`)
- [x] Phase 3: Workspace detail sub-nav; in-shell results at `/app/workspaces/:id/evaluations/:evalId`
- [x] Phase 4: API `presetId` / `workspaceId` filters on datasets and decisions
- [x] Phase 5: Model Registry tabs (Browse | Collections)
- [x] Phase 6: Documentation and route tests

## Review

Navigation consolidates scenario work under **Workspaces** and model curation under **Model Registry** (with Collections tab). Legacy URLs redirect to preserve bookmarks.
