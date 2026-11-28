# Workspace-centric IA v3 — master-detail hub

**Goal:** Make evaluations (and runs/results/decisions) live *inside* workspaces. The
`/app/workspaces` hub becomes a workspace-only master-detail view: a list of
workspaces on the left, the selected workspace's details on the right. Datasets are
promoted to a reusable **top-level** concept with their own sidebar entry.

## Design decisions (confirmed)

- **Hub interaction:** master-detail on the hub itself (list + inline detail panel).
- **Datasets placement:** own top-level sidebar item + real `/app/datasets` page.
- **Legacy URLs:** `/app/evaluations` (list) and `/app/decisions` removed (404).
  Deep link `/app/evaluations/[id]` is retained (still redirects to workspace results).

## Information architecture

- Sidebar: Dashboard · **Workspaces** · **Datasets** · Model Registry · Teams · Members · Settings
- `/app/workspaces` — master-detail. No more `?tab=` library tabs.
  - Left: workspace list with filters (In progress / All / Saved).
  - Right: `WorkspaceDetailPanel` for the selected workspace — tabs Overview · Evaluations · Decisions, plus "Open full workspace" into the journey pages.
  - URL keeps `?filter=` and adds `?workspace=<id>` for deep links / refresh.
- `/app/datasets` — reusable golden datasets library (top level).
- Workspace journey & detail pages under `/app/workspaces/[id]/*` unchanged.

## Work items

- [ ] `routes.ts`: add `datasets`, rework `datasetsHref/evaluationsHref/decisionsHref` no-arg fallbacks, drop `hubLibraryTab`, `WorkspaceHubLibraryTab`, `parseWorkspaceHubTab`, `migrateLibraryPath`, `evaluationsPickWorkspaceHref`; fix `isWorkspacesPath`.
- [ ] `WorkspaceListPanel`: controlled `selectable` mode (`selectedId`, `onselect`, `onloaded`).
- [ ] `WorkspaceDetailPanel` (new): overview/evaluations/decisions for selected workspace.
- [ ] `WorkspacesHubPage`: master-detail layout; URL sync for filter + workspace.
- [ ] `FindModelsShell`: simplify hub title to workspaces only.
- [ ] Delete `WorkspaceHubTabs.svelte`.
- [ ] Astro: rewrite `workspaces/index.astro`; convert `datasets.astro` to a real page; delete `evaluations.astro` + `decisions.astro`.
- [ ] `AppLayout.astro`: add Datasets nav item; update `isActive`.
- [ ] Link fix-ups: `DashboardView`, `return-to.ts`, `CollectionEvaluatePage`, `EvaluationManager`, `EvaluationDetailPage`, `EvaluationNewPage`, `evaluations/new.astro`.
- [ ] Update `routes.test.ts` + any e2e/route tests.
- [ ] Docs: workspace glossary, evaluation ui-flow, consolidation plan, architecture components.
- [ ] Verify: `pnpm test:run` + `pnpm astro check` / `pnpm build`.

## Review

Implemented. `/app/workspaces` is now a master-detail hub: `WorkspaceListPanel`
(selectable, controlled) on the left and a new `WorkspaceDetailPanel`
(Overview / Evaluations / Decisions, scoped by `presetId`) on the right, deep-linked
via `?workspace=<id>` and filtered via `?filter=`. The first workspace auto-selects.
Evaluations, runs, results, and decisions are reached only through a workspace.

Datasets are now a top-level, reusable concept: a new **Datasets** sidebar item and a
real `/app/datasets` page (`DatasetManager`). Legacy `/app/evaluations` (list) and
`/app/decisions` pages were deleted (404); `/app/find/*` and `/app/evaluations/[id]`
redirects remain. Removed the hub library tabs entirely (`WorkspaceHubTabs.svelte`,
`hubLibraryTab`, `WorkspaceHubLibraryTab`, `parseWorkspaceHubTab`, `migrateLibraryPath`,
`evaluationsPickWorkspaceHref`) and simplified `FindModelsShell`.

Verification: `pnpm vitest run` (routes + team-context) green; `pnpm astro check` shows
no diagnostics in app source (only pre-existing test-file errors); `pnpm build` succeeds.
Docs updated: workspace glossary, evaluation ui-flow, consolidation plan.
