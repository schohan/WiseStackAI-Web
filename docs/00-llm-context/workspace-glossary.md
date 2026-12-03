# Workspace glossary

Product and engineering terminology for **workspaces** in WiseStackAI.

> **Superseded (2026-12):** workspaces are now **projects** (`/app/projects`). A project has no scenario: each benchmark and Quick Compare stores its own `scenarioId` (Quick Compare allows null for General). Project requirements hold only compliance; latency and budget limits live on each benchmark. The sections below describe the older preset-backed model and are kept for history. See `docs/application-features.md` for the current behavior.

## Workspace (scenario workspace)

A **workspace** is the org’s living record for one **application scenario**: requirements, **model selection** (`shortlistedModelIds`), **benchmarks** (and their runs/results), production model choice (`validatedSelection`), decision history, and optional **drift watch**. A workspace acts like a project: it **contains** one or more benchmarks and attached data.

- **Persistence:** `presets` collection document with non-empty `scenarioId`
- **Hub (master-detail):** `/app/workspaces` — a **workspace-only** list. Selecting a workspace opens its details (Overview, Benchmarks, Decisions) inline on the same page. The hub has **no** benchmarks/decisions library tabs anymore — workspaces contain those.
  - `?filter=in_progress|all|saved` — workspace list filter
  - `?workspace=<workspaceId>` — deep-links the selected workspace in the detail panel
- **Workspace shell:** `/app/workspaces/[workspaceId]` (overview), `/candidates`, `/evaluate`, `/saved`, `/benchmarks`, `/datasets`, `/decisions`
- **Results (in workspace):** `/app/workspaces/[workspaceId]/benchmarks/[benchmarkId]`
- **Datasets (per project):** every golden dataset has a required `projectId` and is used only inside that project, at `/app/projects/[id]/datasets`. There is no org-level Datasets page.
- **Removed routes:** `/app/benchmarks` (list) and `/app/decisions` no longer exist (return 404) — reach benchmarks and decisions inside a workspace. The deep link `/app/benchmarks/[benchmarkId]` is retained and redirects to the workspace-scoped results when a `workspaceId`/`presetId` is present.
- **Legacy:** `/app/find/*` redirects to `/app/workspaces/*`.
- **Not a workspace:** presets without `scenarioId` (legacy requirement-only profiles) — excluded from workspace lists and dashboard counts

See also: [ui-flow-for-benchmark.md](../03-modules/benchmark/ui-flow-for-benchmark.md).

## Hub layout (master-detail)

`/app/workspaces` is split into a list (left) and a detail panel (right):

| Pane | Content |
| --- | --- |
| Workspace list (`WorkspaceListPanel`, selectable) | Scenario workspace list with `in_progress` / `all` / `saved` filters |
| Detail panel (`WorkspaceDetailPanel`) | For the selected workspace: **Overview** (`WorkspaceContextHeader` + `WorkspaceStatusRail`), **Benchmarks** (`BenchmarkManager` scoped by `presetId`), **Decisions** (`DecisionHistory` scoped by `presetId`), plus an **Open workspace** link into the full journey |

Datasets are a project tab at `/app/projects/[id]/datasets` (`ProjectDatasetsPage` → `DatasetManager`).

## Workspace detail tabs

Inside a workspace (`/app/workspaces/[id]/*`): **All work**, **Benchmarks**, and **Matches** (Quick Compare, gated by `enableQuickCompare` and `quickCompare.read`). Settings remain available at the workspace settings route. Datasets (`/app/projects/[id]/datasets`) and prompts (`/app/projects/[id]/prompt`) are project tabs; neither has a sidebar item. Decisions are reached from the workspace hub detail panel, not from this column.

## Scenario

Catalog entry from `GET /api/orgs/:orgId/benchmark-scenarios` (~60 benchmark types). **New workspace** (`/app/workspaces/new`) creates a preset with a user-chosen **display name** and a stable MongoDB **`_id`** (used in URLs and as `presetId` on benchmarks). Multiple workspaces may reference the same `scenarioId`; renaming the display name does not change `_id` or break links.

## Benchmark

Run stored in `benchmarks`, linked via `presetId` (workspace id). Dataset-backed and metric-scored. Accepting a winner updates `validatedSelection` on the workspace.

## Catalog Compare

Published-score spreadsheet for 2–10 registry models at `/app/compare` (`CompareView`). Not nested in a workspace. Distinct from Benchmarks and from Quick Compare.

## Quick Compare (Phase C OpenRouter)

A **prompt-and-context bake-off** against the top N scored models in a category — find the optimal model for a prompt. Sibling to Benchmarks **inside a workspace** — not a new sidebar item, not a benchmark document. Routes: `/app/workspaces/[id]/quick-compare` (legacy `/trials` redirects).

**Shipped:** catalog ranking (`inferenceModels.scoring`), tenant preview, workspace Quick Compare tab (wizard/results/poll), Execution Plane jobs (mock + OpenRouter chat), credits, winner → eval shortlist, Platform Ops Quick Compare tab. Flag `enableQuickCompare`; permissions `quickCompare.read` / `quickCompare.run`. Live chat: `FEATURE_OPENROUTER_QUICK_COMPARE` (+ legacy `FEATURE_OPENROUTER_TRIALS` alias) + `OPENROUTER_API_KEY` on the EP. Superadmin weights/boosts: `/app/admin/registry?tab=scoring`.

**Not shipped:** TTS/image live run; PRD UC-1.13 / UC-0.7 (Phase D). The new-match prompt field can insert a saved prompt from the organization library.

See [quick-compare/module-context.md](../03-modules/quick-compare/module-context.md) and [model-scoring/module-context.md](../03-modules/model-scoring/module-context.md).

## Inference model

A **live catalog** row in `inferenceModels`, promoted from `stagedModels`. Tenant browse and scoring use inference models only. Staged-only models never appear in Trials preview top N.

## Manual boost

Superadmin additive 0–100 on an inference model’s score (`scoring.manualBoost`). Applied after `computedScore` so a boost of 100 always outranks any computed score.

## Prompts (saved text)

A **prompt template** is named text stored in `promptTemplates`, reused when someone tries one registry model or starts a Quick Compare run. It is not a quick-prompt run and not a match job. Each prompt has a required `projectId` and is listed on that project's Prompt stage (`/app/projects/[id]/prompt`). Everyone who can open the project can use it; there is no visibility setting. Spec: [prompts/module-context.md](../03-modules/prompts/module-context.md).

## Model collection

Org/team named list of inference catalog models (`modelCollections`, permissions `collection.*`). UI: **Model Collections** at `/app/collections`, next to Datasets. Legacy `/app/registry?tab=collections` redirects there.

## Scoring tab

Superadmin UI at `/app/admin/registry?tab=scoring` (not Platform Ops). Edits global scoring profile and per-model `manualBoost`, then recomputes.

## Registry refresh

In-process ingest run (OpenRouter / Artificial Analysis) stored in `registryRefreshJobs`. Superadmin creates a scheduled definition in `platformJobs` at `/app/admin/jobs` (nav: **Jobs**) and can also run it now. Recomputes scores after ingest; scoring failure does not fail ingest.

## Progress stages

| Stage | Meaning |
| --- | --- |
| Discovering | No models selected yet |
| Models selected | `shortlistedModelIds` set |
| Evaluated | `lastBenchmarkId` set |
| Saved | `validatedSelection` set |
| Monitoring | Saved + `driftWatch.enabled` |

## Project (team container)

**Project** is a separate concept: team-scoped folder for presets, datasets, and benchmarks (`projects` collection). Do not call projects “workspaces” in the UI.

## Golden synthesis

**Golden synthesis** generates **draft** golden-dataset rows from uploaded documents (`from_documents`) or pasted context groups (`from_contexts`). A human reviews drafts and **commits** them as a normal golden dataset. Jobs live in `goldenSynthesisJobs`. Feature flag: `FEATURE_GOLDEN_SYNTHESIS`. Product spec: [golden-synthesis.md](../00-product/golden-synthesis.md).

- **Tenant UI:** `/app/projects/[id]/datasets` (From documents / From contexts tabs)
- **Statuses:** `queued` → `parsing` → `generating` → `ready_for_review` → `committed` (also `failed`, `cancelled`)
- **Credits:** 2 per golden + 1 per source document, deducted on commit (`golden_synthesis`)

## Platform Ops

Superadmin-only production support at `/app/admin/ops` (nav: **Ops**). Tabs: Overview, Evals, **Synthesis**, Execution plane. Recent registry refresh runs are listed on **Overview**; creating, scheduling, and running them lives at `/app/admin/jobs` (nav: **Jobs**). The `#synthesis` tab lists persisted synthesis jobs across tenants; the Execution plane tab lists **in-memory** jobs on the worker (lost on restart). **Scoring** is not an Ops tab — it lives on `/app/admin/registry?tab=scoring`. Product spec: [platform-ops.md](../00-product/platform-ops.md).

## Code references

| Concept | Type / module |
| --- | --- |
| UI type | `ScenarioWorkspace` in `apps/control-plane/src/lib/find/types.ts` |
| Routes | `FIND_ROUTES` in `apps/control-plane/src/lib/find/routes.ts` |
| List filter | `listWorkspaces()` → presets with `scenarioId` |
| Stats | `computeWorkspaceStats()` in `apps/control-plane/src/lib/find/workspace-stats.ts` |
| Dashboard API | `stats.workspaces` on `GET /api/orgs/:orgId/dashboard` |
| Scoring | `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/` |
| Collections | `apps/control-plane/src/lib/features/model-collections/workflows/collections/` |
| Prompts (planned) | `docs/03-modules/prompts/module-context.md` |
| Catalog compare | `apps/control-plane/src/components/analysis/CompareView.svelte` |
