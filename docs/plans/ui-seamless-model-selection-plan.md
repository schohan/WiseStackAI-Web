# UI Plan: Seamless Progressive Model Selection

**Status:** Draft for review  
**Scope:** App shell, navigation, and model-selection flows (Presets, Scenarios, Datasets, Evaluations, Decisions, Drift)  
**Out of scope for this plan:** Backend schema changes unless noted as dependencies

---

## 1. Problem statement

Today the product exposes **five parallel sidebar destinations** (Presets, Datasets, Scenarios, Evaluations, Decisions) plus Model Registry. Each area has its own list/detail pattern and CTAs, but they do not read as **one journey**:

| Pain | Evidence in codebase |
|------|----------------------|
| **Choppy mental model** | User must know whether to start at Scenarios, Presets, or Evaluations |
| **Duplicate entry points** | Scenario catalog → wizard; Presets → instant match (no wizard); Dashboard → presets/datasets/evaluations (no scenarios) |
| **Weak continuity** | `EvaluationWizard` supports `?scenarioId=` but not `?presetId=`; presets don’t launch evaluation with model selection |
| **Marketing ≠ product** | `SolutionWorkflow` (6 steps ending in Drift) is not reflected in app nav or dashboard |
| **Orphan routes** | `/app/compare`, `/app/recommendations` exist but are not in sidebar and barely linked |
| **Dead paths** | `EvaluationSetup.svelte` and unused `EvaluationManager` views add maintenance noise |

**User intent (from PRD / personas):**  
> Select a model that fits my application needs — **progressively**: filter by scenario → optionally ground in my data → evaluate candidates → **save** winners for ongoing drift watch.

---

## 2. Target experience (north-star journey)

One primary narrative, with **optional depth** at each stage (not five separate products).

```mermaid
flowchart LR
  A[Choose scenario] --> B[See matching models]
  B --> C{Need proof on my data?}
  C -->|No| D[Model selection / save for later]
  C -->|Yes| E[Attach golden dataset]
  E --> F[Run evaluation]
  F --> G[Pick tier / promote model]
  G --> H[Track drift on saved models]
```

### Stage definitions

| Stage | User goal | Depth | Existing building blocks |
|-------|-----------|-------|---------------------------|
| **1. Discover** | “What models fit this use case?” | Scenario pick + registry filters | `ScenarioCatalog`, evaluation-scenarios API, `PresetMatchResults` / preset match |
| **2. Models** | “These are my candidates” | Save 3–15 models to a scenario workspace | Preset model selection (planned in module docs; UI partial) |
| **3. Validate** (optional) | “Prove it on *my* workload” | Dataset upload/select + multi-model eval | `EvaluationWizard`, `DatasetManager`, `SampleDatasetGallery` |
| **4. Decide** | “This is our production choice” | Three-tier pick + audit | `EvaluationResultsDashboard`, `DecisionHistory` |
| **5. Monitor** (T2) | “Tell me when something better/cheaper appears” | Drift watch on saved models | Tier 2 drift stories; not in current sidebar |

**Principle:** Every screen answers *“Where am I in this journey?”* and shows **what’s done / what’s next**, not “you are in the Datasets module.”

---

## 3. Information architecture (IA) changes

### 3.1 Primary nav — journey-first

Replace the flat list of artifact modules with **two zones**:

**Zone A — Work (journey)**

| Label | Route | Role |
|-------|-------|------|
| **Dashboard** | `/app` | Resume in-progress journeys; getting-started aligned to stages |
| **Find models** | `/app/find` (new) | Hub: start/resume progressive selection |
| **My scenarios** | `/app/scenarios` | Saved scenario workspaces (presets + active model selections + linked evals) |
| **Decisions** | `/app/decisions` | Audit trail (unchanged purpose) |

**Zone B — Library (supporting assets)**

| Label | Route | Role |
|-------|-------|------|
| **Model registry** | `/app/registry` | Browse/reference; link into Find models |
| **Datasets** | `/app/datasets` | Golden dataset library; embedded in wizard too |
| **Evaluations** | `/app/evaluations` | Run history / re-open results; secondary to journey |

**Remove or fold:**

- **Presets** as top-level nav → becomes **My scenarios** (same data, journey framing).
- **Scenarios** (catalog-only page) → **Step 1 inside Find models**, not a sibling nav item.
- **Compare / Recommendations** orphan routes → fold into Find models step 1–2 or delete after migration.

### 3.2 Route model for the guided flow

Introduce a **workspace-centric** URL pattern so users can bookmark and resume:

```
/app/find                          → landing: recent workspaces + “Start”
/app/find/new                      → step 1: scenario catalog
/app/find/[workspaceId]            → workspace shell (progress stepper)
/app/find/[workspaceId]/candidates → step 2: filtered/selected models
/app/find/[workspaceId]/evaluate   → step 3–5: dataset + eval (wizard embed)
/app/find/[workspaceId]/results      → redirect to /app/evaluations/[id] or embed
```

**Workspace** = today’s **preset** document, extended with:

- `scenarioId` (catalog scenario)
- `shortlistedModelIds[]`
- `canonicalDataset` (optional)
- `validatedSelection` / final models (for drift)
- `lastEvaluationId` (continuity)

*If backend model selection fields are not ready in Phase 1, workspace can be client-stored preset + scenario link until API catches up.*

### 3.3 Deep links (preserve and extend)

| Query param | Behavior |
|-------------|----------|
| `?scenarioId=` | Pre-select scenario in Find models / wizard |
| `?presetId=` / `?workspaceId=` | Open existing workspace at last incomplete step |
| `?evaluationId=` | Jump to results; highlight “Save to scenario” if not yet promoted |

---

## 4. Screen-by-screen design

### 4.1 Dashboard (`DashboardView`)

**Change:** Replace disconnected stat cards with a **journey card**:

- Primary CTA: **Find models for a scenario**
- Secondary: Resume **N in-progress scenarios** (workspaces with no final selection)
- Getting-started checklist aligned to stages: Scenario → Model selection → (optional) Dataset → Evaluation → Saved model
- Keep stats (evaluations, decisions) as supporting metrics, not primary CTAs

### 4.2 Find models hub (`/app/find`) — **new**

**Layout:** Split view

- **Left:** “Start new” + recent workspaces (name, scenario badge, progress pill: Discover | Models selected | Evaluated | Saved)
- **Right:** Quick scenario search (reuse `ScenarioCatalog` list UI, compact)

**Actions:**

- Select scenario → create workspace → go to candidates
- Click workspace → resume at last step

### 4.3 Step 1 — Scenario selection (embed `ScenarioCatalog`)

- Single-purpose: pick evaluation scenario (business context)
- On select: optional **refine requirements** drawer (today’s `PresetEditor` fields: latency, budget, compliance) — progressive disclosure, not required upfront
- CTA: **See matching models** (not “Run Evaluation” — that implies step 3)

**Copy shift:** “Evaluation Scenarios” → “What are you building?” / “Application scenario”

### 4.4 Step 2 — Candidates (`/app/find/[id]/candidates`) — **new shell**

Unified view replacing disconnected preset match + registry browse:

- **Header:** Scenario title + requirement chips + edit refinements
- **Model grid/table:** From `GET presets/:id/match` (or scenario-based match when API supports scenario-only match)
- **Actions per model:** Add/remove from selection; open registry detail in drawer
- **Footer CTAs:**
  - **Save selection** (stay in discover mode)
  - **Evaluate on my data** → step 3 (enabled when ≥2 models selected OR “evaluate all matches” with confirm)
  - **Skip evaluation** (T1): save model selection only; drift watch deferred

**UX detail:** Show estimated eval cost when user selects N models (reuse evaluation estimate API if available).

### 4.5 Step 3 — Validate (`EvaluationWizard` embedded)

Do **not** rebuild the wizard; **embed** existing `EvaluationWizard` inside workspace shell:

- Pre-fill: `scenarioId`, `presetId`/`workspaceId`, `selectedModelIds` from workspace model selection
- Hide redundant scenario step OR show as read-only summary with “Change” link back to step 1
- Dataset step: inline link “Manage in library” opens datasets in slide-over, not full navigation away
- On complete: return to workspace with results linked

**Progress stepper (workspace chrome):**

```
Scenario → Candidates → Dataset → Run → Results → Save
```

Wizard’s internal steps map under “Dataset → Run → Results.”

### 4.6 Step 4 — Results & save (`EvaluationResultsDashboard`)

Enhance results page for journey continuity:

- **Breadcrumb:** Find models › [Workspace name] › Results
- **Primary CTA:** **Save as scenario model** (promote to final list / validated selection on workspace)
- **Secondary:** Enable drift watch (T2 — disabled with upgrade tooltip if not entitled)
- **Tertiary:** Export / share (existing)

Connect to **Decisions** automatically (already happens); show link “View in decision history.”

### 4.7 My scenarios (`/app/scenarios` — reframed)

List **workspaces**, not raw presets:

| Column | Content |
|--------|---------|
| Scenario | Catalog scenario name |
| Status | Discovering / Models selected / Validated / Monitoring |
| Models | Model selection count or saved model chip |
| Last eval | Link if exists |
| Actions | Resume · Run again · Configure drift |

Preset CRUD moves here; “Create preset” → “New scenario workspace.”

### 4.8 Library pages (datasets, evaluations, registry)

Keep for power users and cross-team assets, but:

- Add **context banner** when user arrived from a workspace: “Returning to: PII Detection workspace”
- Evaluations list: group or filter by `workspaceId` / `presetId`
- Datasets: tag which scenarios they’re used for (when metadata exists)

---

## 5. Component & code changes (implementation map)

| Area | Action | Files / components |
|------|--------|-------------------|
| Nav | Restructure `navItems`; add Find models | `apps/control-plane/src/layouts/AppLayout.astro` |
| Hub | New Find models landing | `apps/control-plane/src/components/find/FindModelsHub.svelte` (new) |
| Workspace shell | Stepper + child routes | `apps/control-plane/src/components/find/ScenarioWorkspace.svelte` (new) |
| Scenario pick | Extract/reuse catalog | Refactor `ScenarioCatalog.svelte` → shared `ScenarioPicker.svelte` |
| Candidates | Model selection UI | `apps/control-plane/src/components/find/WorkspaceCandidatesPage.svelte`; reuse `PresetMatchResults` patterns |
| Wizard | Embed + query params | `EvaluationWizard.svelte`, `EvaluationNewPage.svelte` |
| Presets | Rename in UI only (Phase 1) | `PresetManager.svelte` labels/copy |
| Results | Breadcrumb + save CTA | `EvaluationResultsDashboard.svelte` |
| Dashboard | Journey-first CTAs | `DashboardView.svelte` |
| Routes | Astro pages under `/app/find/*` | `apps/control-plane/src/pages/app/find/` (new) |
| Cleanup | Remove dead setup path | `EvaluationSetup.svelte`, unused `EvaluationManager` branches |
| Orphans | Redirect or remove | `compare.astro`, `recommendations.astro` |

---

## 6. Phased rollout

### Phase 1 — Navigation & continuity (MVP cohesion)

**Goal:** Feels like one flow without major backend work.

- [x] Add `/app/find` hub + “Find models” in sidebar
- [x] Scenario catalog as step 1; create/link preset on scenario select
- [x] `?presetId=` + `?scenarioId=` on evaluation wizard; pass model selection model IDs when preset has them
- [x] Dashboard + scenario CTAs point to `/app/find` instead of disparate routes
- [x] Results page: breadcrumb + “Save to scenario” prominent
- [x] Rename “Presets” → “My scenarios” in nav (route can stay `/app/presets` temporarily)
- [x] Remove or redirect orphan compare/recommendations routes

**Acceptance:** User can go Dashboard → Find models → Scenario → Match view → Evaluate → Save, without guessing which sidebar item to use.

### Phase 2 — Workspace shell & model selection UX

**Goal:** Persistent progress and model selection management.

- [x] `/app/find/[workspaceId]` routes with stepper
- [x] Candidate model selection UI with add/remove and “Evaluate N models”
- [x] API: persist `shortlistedModelIds` on preset (if not already)
- [x] My scenarios list shows progress state
- [x] Evaluations list filtered by workspace

**Acceptance:** User can leave and resume; model selection survives refresh.

### Phase 3 — Drift & monitor loop (T2 alignment)

**Goal:** Close the loop to marketing’s step 6.

- [x] After save: “Monitor for drift” toggle → drift watch config (Tier 2)
- [x] My scenarios status includes “Monitoring”
- [x] Notifications surface on dashboard

**Acceptance:** Saved model from evaluation can enable watch in same session.

### Phase 4 — Polish & power-user paths

- [x] Registry “Add to workspace model selection” from model detail
- [x] Inline dataset upload in wizard slide-over
- [x] Empty states and onboarding copy aligned to journey
- [x] Delete legacy `EvaluationSetup` and consolidate evaluation entry to `/app/find/.../evaluate` and `/app/evaluations/new` (redirect)

---

## 7. Conceptual alignment: Scenarios vs Presets

| Concept | User-facing name | Technical home |
|---------|------------------|----------------|
| Catalog scenario | “Application scenario” (template) | `evaluation-scenarios` API |
| User’s saved work | “My scenario” / workspace | `presets` collection (+ `scenarioId` field to add) |
| Instant filter | “Matching models” | `presets/:id/match` |
| Proof | “Evaluation” | `evaluations` |
| Production choice | “Saved model” | `validatedSelection` + final model list |
| Ongoing | “Drift watch” | Tier 2 module |

**Phase 1 workaround:** On scenario select, auto-create or pick a preset named after the scenario so existing match/eval APIs work without schema migration.

---

## 8. UX patterns to standardize

1. **Workspace stepper** — Same component on all Find models sub-routes (like wizard progress bar, but journey-level).
2. **Context header** — Scenario name + team + status pill on every step.
3. **Primary vs optional steps** — Visually distinguish “Evaluate on my data” as optional depth, not a required detour.
4. **Resume cards** — Dashboard and Find hub show incomplete workspaces.
5. **Avoid navigation traps** — Library pages opened from flow use slide-over or `?returnTo=` instead of losing workspace context.

---

## 9. Copy & terminology (user-facing)

| Old | New |
|-----|-----|
| Presets | My scenarios |
| Evaluation Scenarios (page title) | Find models · Choose scenario |
| Run Evaluation (from catalog) | Evaluate candidates (after model selection) |
| Match results (orphan on preset detail) | Candidates (step 2) |
| Validated selection | Saved model for this scenario |
| Decisions | Decision history (keep) |

---

## 10. Success metrics

| Metric | How to measure |
|--------|----------------|
| **Flow completion** | % workspaces that reach saved model within 7 days |
| **Time to first model selection** | Scenario select → model selection save |
| **Eval attach rate** | % workspaces that run evaluation vs selection-only |
| **Navigation confusion** | Reduction in direct hops: scenarios → datasets → evaluations without workspace |
| **Resume rate** | Users returning to `/app/find/[id]` |

---

## 11. Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Model selection API not implemented | Phase 1: session/local state + preset requirements only; Phase 2: persist |
| Two names for same thing (preset vs scenario) | Single UI vocabulary; technical debt documented in preset module |
| Wizard embed breaks layout | Dedicated layout slot in workspace shell; test mobile stepper |
| Power users want direct dataset page | Keep library nav; add return context |
| Large eval cost from “all matches” | Confirm modal + estimate; default to model selection |

---

## 12. Open questions (decide before Phase 2)

1. **Auto-create preset** on every scenario pick, or explicit “Save scenario” action?
2. **Minimum model selection size** before evaluation (2? 1?) vs allow single-model eval?
3. **Rename route** `/app/presets` → `/app/scenarios` immediately or redirect for bookmarks?
4. **Team/project scoping** — Is workspace = team preset only, or org-wide scenario templates too?
5. **Drift in T1 UI** — Show disabled “Monitor” with upgrade CTA, or hide until T2?

---

## 13. Documentation updates (after implementation)

- `docs/03-modules/evaluation/ui-flow-for-evaluation.md` — align IA section with journey nav
- `docs/03-modules/preset/implementation-status.md` — model selection + scenarioId linkage
- PRD traceability — map UC-1.2, UC-1.3, UC-1.5, UC-1.7 to new routes

---

## 14. Recommended starting point

**Phase 1 only** delivers the highest perceived cohesion for lowest risk:

1. New **Find models** hub and sidebar entry  
2. Wire all CTAs through it  
3. Wizard accepts `presetId` + pre-selected models  
4. Results → Save to scenario  
5. Nav rename Presets → My scenarios  

Estimated touch: ~8–12 files, no new backend required for a credible demo (auto-create preset on scenario select).

---

*Review this plan before implementation. Adjust open questions in §12, then track execution in `docs/plans/todo.md`.*

---

## Implemented IA v2 (workspace-centric UX)

Supersedes parts of §3.1 (separate Datasets / Evaluations / Decisions / Collections nav items).

- **Sidebar:** Dashboard → Workspaces → Model Registry → Teams / Members / Settings
- **Workspaces hub tabs:** `?tab=evaluations|datasets|decisions`
- **Workspace detail tabs:** overview, evaluations, datasets, decisions
- **Results in workspace shell:** `/app/workspaces/:id/evaluations/:evalId`
- **Collections under registry:** `/app/registry?tab=collections`

Tracked in `docs/plans/workspace-ux-consolidation-plan.md`.
