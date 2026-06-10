# Seeds & migration cleanup

- [x] Review seeds vs current rbac.schema and workspace/scenario model
- [x] Update 001-init-schema for evaluationScenarios + modelCollections
- [x] Remove obsolete incremental RBAC seeds (007–013, 015)
- [x] Add idempotent rbac-sync seed (016) for upgraded databases
- [x] Update run-seeds.ts and admin.service.ts
- [x] Verify: rbac.schema tests pass; migrations run cleanly

## Review notes

- **Scenarios** (`evaluationScenarios`): platform-wide catalog templates, seeded by 014.
- **Workspaces** (`presets` collection, `presetKind=workspace`): tenant journey containers; RBAC still uses `preset.*` permission keys (API unchanged).
- **Removed** incremental RBAC seeds 007–013, 015 — all mappings now live in `rbac.schema.ts` + seed 001; seed 016 syncs upgraded DBs.
- **001-init-schema** now creates `evaluationScenarios`, `modelCollections`, and their indexes for fresh databases.

# Scenario selection as model filtering

- [x] Extract scenario→capability matching into shared server-safe module (`src/lib/modules/evaluation-scenarios/scenario-capability-match.ts`)
- [x] Create `ScenarioFilterSelect.svelte` (searchable, category-grouped dropdown)
- [x] Remove standalone Scenario step from evaluation creation wizard (Details → Models)
- [x] Integrate scenario filter into Models step; draft creation moved to models-continue
- [x] Add scenario filter to registry `FilterSidebar` + `scenario` query param
- [x] Add `GET /api/registry/evaluation-scenarios` + server-side scenario filter in inference-models browse
- [x] Verify: unit tests (10 pass), astro check clean for touched files, browser-tested wizard + registry

## Review notes

- Scenario is still required (drives draft `scenarioId`, eval metrics, sample dataset filter) — it's now selected inline on the Models step instead of a dedicated step.
- Wizard match recomputation is client-side via `$derived` (models fetched once, switching scenarios is instant).
- Registry scenario filter merges inference row modalities with catalog `capabilities` for matching; unknown scenario ids are ignored rather than failing the browse.
- Pre-existing failures untouched: `workspace-progress.test.ts` (1 test) and ~23 `astro check` errors elsewhere — confirmed present on HEAD before these changes.
