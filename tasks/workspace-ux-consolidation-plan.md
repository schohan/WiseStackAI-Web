# Workspace UX consolidation — execution checklist

**Status:** Implemented (IA v2)  
**Plan reference:** workspace-centric UX (sidebar + hub tabs + registry collections merge)

## Phases

- [x] Phase 1: Slim sidebar; redirects for `/app/datasets`, `/app/evaluations`, `/app/decisions`, `/app/collections`
- [x] Phase 2: Workspaces hub tabs (`?tab=evaluations|datasets|decisions`)
- [x] Phase 3: Workspace detail sub-nav; in-shell results at `/app/workspaces/:id/evaluations/:evalId`
- [x] Phase 4: API `presetId` / `workspaceId` filters on datasets and decisions
- [x] Phase 5: Model Registry tabs (Browse | Collections)
- [x] Phase 6: Documentation and route tests

## Review

Navigation consolidates scenario work under **Workspaces** and model curation under **Model Registry** (with Collections tab). Legacy URLs redirect to preserve bookmarks.
