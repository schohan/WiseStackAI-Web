# Workspace → Project + Evaluations Refactor Plan

**Status:** Planning (not started)  
**Date:** 2026-06-04  
**Goal:** Treat **workspace** as a software project (title, description, creator, team sharing). Treat **evaluations** as the unit of model-selection work (scenario, datasets, runs, results, reports). Multiple evaluations per workspace (embeddings, chat, etc.).

---

## Executive summary

Today a “workspace” is a `presets` document **created together with a catalog scenario** (`scenarioId`), and journey state (model shortlist, last eval, champion, drift watch) lives on the **preset**. Evaluations already link via `presetId`, but the product flow assumes **one linear journey per workspace**.

The target model inverts that:

| Layer | Owns |
| --- | --- |
| **Workspace** | Title, description, creator, team/org visibility, archive/delete |
| **Evaluation** | Title, scenario (catalog or custom), requirements, model shortlist, dataset, run, results, report, optional champion + drift watch |

**Recommendation:** Keep persistence in `presets` + `evaluations` (no new collection in v1). Add an explicit workspace discriminator, relax/create rules, migrate journey fields from preset → evaluation, and reshape UI/routes around an **evaluation-centric** sub-journey inside each workspace.

---

## Current state (baseline)

### Persistence

- **Workspace** = `presets` doc with non-empty `scenarioId` (`isScenarioWorkspace` in `workspace-stats.ts`).
- **Evaluation** = `evaluations` doc with optional `presetId`, `scenarioId`, `datasetId`, `modelIds`, `status`, `summary`, `recommendations`; results in `evaluationResults`.
- **Creator** = `createdBy` on preset; **not** exposed on `ScenarioWorkspace` UI type.
- **Team share** = `teamId` + `visibility` (`private` \| `team` \| `org`); scenario create defaults `visibility: "team"`. No dedicated share UI.

### Creation (`/app/workspaces/new`)

- `FindModelsNewPage` → `ScenarioPicker` → user picks **catalog scenario** + **display name**.
- `createScenarioWorkspace()` POSTs preset with catalog `description`, `scenarioId`, inferred `requirements.taskType`, `visibility: "team"`.
- Redirect → `/app/workspaces/[id]/candidates` (linear journey).

### Journey (workspace-level)

`JOURNEY_STEPS`: scenario → candidates → evaluate → results → saved. Progress derived from preset fields: `shortlistedModelIds`, `lastEvaluationId`, `validatedSelection`, `driftWatch`.

### Gaps vs target

| Requirement | Today |
| --- | --- |
| Create with title + description + creator only | Scenario required at create; description from catalog |
| Share workspace with team | Implicit via `teamId`/`visibility`; no UI |
| Multiple evaluations per workspace | Supported in DB; UX is single linear journey |
| Scenario on evaluation | Partially (`evaluation.scenarioId`); workspace still owns `scenarioId` |

---

## Target product model

### Workspace (project container)

**At creation (only):**

- Title (`name`)
- Description (user-authored)
- Creator (`createdBy` — server-set, shown in UI)
- Team sharing: pick team + visibility (`team` recommended default)

**Not at creation:** scenario, requirements, models, datasets, evaluations.

**After creation:** settings can edit title/description/visibility/team; show creator (read-only). Archive/delete rules unchanged in spirit (block if active evals / monitoring on any child eval).

### Evaluation (model-selection experiment)

Each evaluation belongs to exactly one workspace (`presetId`).

| Field / concern | Evaluation owns |
| --- | --- |
| Title | `name` |
| Scenario | `scenarioId` (catalog) or custom scenario payload (new) |
| Requirements / task type | Move from preset; derived from scenario |
| Model shortlist | Move `shortlistedModelIds` from preset → eval (or `modelIds` pre-run) |
| Dataset | `datasetId` + version; optional per-eval canonical link |
| Run | `status`, `progress`, run endpoint |
| Results | `evaluationResults` + `summary` |
| Report | `getEvaluationReport()` (existing) |
| Champion | Move `validatedSelection` to eval (`acceptedForPresetId` already exists) |
| Drift watch | Move `driftWatch` to eval or link via `validatedSelection.evaluationId` |

Workspace **overview** lists evaluations (cards: title, scenario, status, last updated). Primary CTA: **New evaluation**.

### Mental model for users

> “I created a project for our RAG assistant. Inside it I run separate evaluations for embeddings vs chat vs summarization, each with its own dataset and champion model.”

---

## Architecture decision: evolve presets vs new collection

| Option | Pros | Cons |
| --- | --- | --- |
| **A. Evolve `presets`** | Minimal churn; `presetId` URLs stable; existing APIs | Name “preset” leaks in code |
| **B. New `workspaces` collection** | Clean domain language | Large migration; duplicate RBAC; URL breakage |

**Choose A for v1.** Introduce explicit `presetKind: "workspace" | "requirements_profile"` (name TBD) instead of inferring workspace from `scenarioId`.

**Workspace list filter:** `presetKind === "workspace"` OR legacy `scenarioId` present (until migration completes).

---

## Data model changes

### 1. Preset / workspace document

```ts
// preset.schema.ts (conceptual)
presetKind: "workspace" | "requirements_profile"; // default requirements_profile for legacy

// Workspace container fields (keep)
name, description?, organizationId, teamId, visibility, status?, createdBy, createdAt, updatedAt

// Deprecate on workspace presets (migrate to evaluations)
scenarioId?, requirements?, shortlistedModelIds?, lastEvaluationId?,
canonicalDataset?, validatedSelection?, driftWatch?
```

**Create API (`POST /presets`):**

- New path for workspaces: `presetKind: "workspace"`, `name`, `description` required optional, `teamId`, `visibility`.
- `requirements` optional when `presetKind === "workspace"` (or default `{ taskType: "general" }` internally for backward compat).
- Do **not** require `scenarioId` for workspace create.

### 2. Evaluation document

Add / formalize fields moved from preset:

```ts
shortlistedModelIds?: string[];  // pre-run model pick (journey step)
// scenarioId, requirements already partially exist
customScenario?: { title, description, evalMetrics, ... }; // v2 if not using catalog only
driftWatch?: DriftWatchConfig;
validatedSelection?: { modelId, tier, acceptedAt, acceptedBy }; // eval-local champion
```

Keep `presetId` required for workspace-scoped evaluations (enforce in service when `presetKind` parent is workspace).

### 3. Migration `007-workspace-preset-kind.ts`

1. Set `presetKind: "workspace"` for all presets where `scenarioId` is non-empty.
2. For each such preset with journey state and **zero** evaluations: create stub evaluation (optional — see below).
3. For presets with journey state and **existing** evaluations:
   - Copy `scenarioId`, `shortlistedModelIds`, `canonicalDataset`, `validatedSelection`, `driftWatch` to the **most recent** evaluation (or one matching `lastEvaluationId`).
4. Strip migrated fields from preset (or leave read-only shim for one release — prefer strip + API shim).

**Stub evaluation strategy (legacy in-progress workspaces):**

- If `lastEvaluationId` set → migrate state to that eval.
- Else if `shortlistedModelIds` or `scenarioId` → create evaluation `{ name: "Initial evaluation", scenarioId, shortlistedModelIds, status: "draft" }` (new draft status optional).
- Else → no stub; empty workspace.

### 4. Types & API surface

- Extend `ScenarioWorkspace` → `Workspace` (or keep alias): add `createdBy`, `createdByName?`, `visibility`, `presetKind`; remove journey fields from workspace type.
- Add `WorkspaceEvaluationSummary` for list views.
- `GET /api/orgs/:orgId/presets/:id/evaluations` — optional convenience aggregator (or keep client filter on evaluations list).

---

## UX / route plan

### Phase 1 — Workspace creation & settings (container only)

| Area | Change |
| --- | --- |
| `/app/workspaces/new` | Replace `ScenarioPicker` with `WorkspaceCreateForm`: title, description, team + visibility (reuse team context from session; allow org-wide). Show “You’ll add scenarios when you create an evaluation.” |
| `workspace-api.ts` | `createWorkspace({ name, description, teamId, visibility })` — no scenario |
| Post-create redirect | `/app/workspaces/[id]` (overview), not `/candidates` |
| Settings | Expose visibility + team picker; show creator |
| Hub list | Cards show evaluation count + “last activity”, not journey stage from preset |

### Phase 2 — Evaluation-centric journey inside workspace

| Area | Change |
| --- | --- |
| Workspace sub-nav | **Overview** \| **Evaluations** \| **Datasets** \| **Decisions** (keep); demote or remove workspace-level **Candidates / Evaluate / Saved** tabs from primary nav |
| New evaluation | `/app/workspaces/[id]/evaluations/new` — scenario picker (catalog + “custom” later), title, then model selection → dataset → run (reuse `EvaluationWizard` with `presetId` fixed) |
| Per-eval routes | `/app/workspaces/[id]/evaluations/[evalId]/candidates` (optional), `.../evaluate`, `.../results`, `.../report` |
| `JourneyStepper` | Scope to **evaluation id**, not workspace id |
| `workspace-progress.ts` | Compute progress per evaluation; workspace aggregate = max stage or “has champion” badge |
| `getWorkspaceResumeUrl` | Resume **latest in-progress evaluation** or overview |

### Phase 3 — Team sharing UX

| Area | Change |
| --- | --- |
| Create form | Visibility: Private / Team / Organization; team selector when Team |
| Settings | Same controls; explain who can see workspace + child evaluations |
| Access control | Reuse `PresetRepository.findAccessible`; ensure evaluations inherit workspace visibility checks on read |
| Optional v2 | Workspace-level `sharedWith[]` (member granularity) — only if product needs finer than team |

### Phase 4 — Cleanup & docs

- Update `docs/00-llm-context/workspace-glossary.md`
- Redirect legacy bookmarks: workspace URLs stable (`preset _id`)
- E2E: `engineering-leader`, `platform-lead`, `finance-user` specs
- Remove dead code: workspace-level `ScenarioPicker` on new page; `createScenarioWorkspace` or repurpose

---

## API checklist

| Endpoint | Change |
| --- | --- |
| `POST /presets` | Support workspace create without `scenarioId`/`requirements`; set `presetKind` |
| `PUT /presets/:id` | Reject journey fields on workspace kind (or noop with warning) |
| `GET /presets` | List workspaces via `presetKind` + legacy `scenarioId` |
| `POST /evaluations` | Require `presetId` for workspace flow; require `scenarioId` or `customScenario` |
| `PUT /evaluations/:id` | Support `shortlistedModelIds`, drift watch, accept winner |
| `POST /presets/:id/accept-evaluation` | Move to `POST /evaluations/:id/accept` or keep proxy |
| `POST /presets/:id/canonical-dataset` | Move to evaluation-scoped link |
| Dashboard stats | `stats.workspaces` uses new filter; count evaluations per workspace |

---

## Implementation phases (build order)

### Phase 0 — Plan sign-off
- [ ] Review this doc with product/engineering
- [ ] Confirm: custom scenarios in v1 or catalog-only first?
- [ ] Confirm: champion model per evaluation vs one per workspace

### Phase 1 — Schema + migration (backend)
- [ ] Add `presetKind` to schema + repository
- [ ] Migration 007 + backfill tests
- [ ] Relax `POST /presets` validation for workspace kind
- [ ] Move accept-evaluation / canonical-dataset / drift-watch handlers to evaluation scope (keep preset proxies deprecated one release)

### Phase 2 — Workspace create + settings (frontend)
- [ ] `WorkspaceCreateForm.svelte`
- [ ] Update `FindModelsNewPage` / `workspace-api.ts`
- [ ] Settings: visibility, team, creator display
- [ ] Update `ScenarioWorkspace` type + `presetDocumentToWorkspace`

### Phase 3 — Evaluation list + new evaluation flow
- [ ] Overview: evaluation list + “New evaluation”
- [ ] `evaluations/new` route + wizard entry with scenario step
- [ ] Per-evaluation journey stepper + progress
- [ ] Migrate `shortlistedModelIds` reads/writes to evaluation APIs

### Phase 4 — Deprecate workspace-level journey routes
- [ ] Redirect `/candidates`, `/evaluate`, `/saved` → overview or latest eval
- [ ] Update hub `WorkspaceDetailPanel`, strips, dashboard notifications
- [ ] Update e2e tests

### Phase 5 — Data migration in production + remove shims
- [ ] Run migration
- [ ] Remove legacy `scenarioId`-as-workspace-marker
- [ ] Remove preset journey fields from code paths

---

## Testing strategy

| Layer | Tests |
| --- | --- |
| Migration | Unit: backfill mapping for preset with/without evals |
| API | POST workspace without scenario; POST eval with scenario + presetId |
| Access | Team A cannot read Team B workspace when visibility team |
| UI | E2E: create workspace → create two evaluations → run one |
| Regression | `workspace-stats.test.ts`, `workspace-progress.test.ts`, `preset.delete-rules.test.ts` |

---

## Risks & mitigations

| Risk | Mitigation |
| --- | --- |
| Broken in-progress workspaces mid-migration | Shim: read journey fields from preset if eval missing; migration creates stub eval |
| URL/bookmark churn | Keep `/app/workspaces/[presetId]`; add eval-scoped routes only |
| `requirements.taskType` required by API | Default for workspace kind; real requirements on evaluation create |
| Duplicate champions across evals | UI: “Production model” per evaluation; workspace overview shows table |
| Tier limits (`TIER_WORKSPACE_LIMITS`) | Count `presetKind: workspace` only; document in billing (`maxWorkspaces`) |

---

## Open questions (decide before Phase 1 coding)

1. **Custom scenarios in v1?** Catalog-only is faster; custom = new sub-doc on evaluation + validation.
2. **Champion model scope?** Recommended: per evaluation; workspace overview summarizes.
3. **Datasets:** Stay org/team library with per-eval attach (current) vs workspace-owned datasets — keep reusable library per glossary.
4. **Rename “preset” in user-facing strings?** Can stay internal; UI says Workspace everywhere.

---

## Files likely touched (reference)

| Concern | Paths |
| --- | --- |
| Schema | `preset.schema.ts`, `evaluation.schema.ts` |
| Migration | `apps/control-plane/src/lib/db/migrations/007-workspace-preset-kind.ts`, `run-migrations.ts` |
| Services | `preset.service.ts`, `evaluation.service.ts`, `preset.repository.ts` |
| Workspace domain | `workspace-stats.ts`, `workspace-progress.ts`, `workspace-api.ts`, `types.ts`, `routes.ts` |
| UI create | `FindModelsNewPage.svelte`, new `WorkspaceCreateForm.svelte` |
| UI shell | `WorkspaceOverviewPage.svelte`, `WorkspaceSubNav.svelte`, `EvaluationWizard.svelte`, `WorkspaceLibraryPage.svelte` |
| APIs | `presets/index.ts`, `presets/[presetId].ts`, `evaluations/index.ts` |
| Docs | `workspace-glossary.md` |

---

## Success criteria

- User can create a workspace with **only** title, description, and team sharing; creator visible.
- User can create **multiple** evaluations in one workspace, each with its own scenario, dataset, run, results, and report.
- No scenario selection on `/app/workspaces/new`.
- Existing workspaces (with `scenarioId`) continue to work after migration with data preserved on an evaluation.
- Team members in the shared team can access the workspace and its evaluations per visibility rules.
