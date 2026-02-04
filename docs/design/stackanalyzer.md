# Stack Analyzer – Design Plan

## 1. Purpose

The **Stack Analyzer** is a user-facing flow that lets users:

1. **Create filters** – Build provider/model selection criteria (hard constraints + soft preferences) via a filter-builder UI.
2. **Save custom presets** – Persist filter configurations as named presets for reuse.
3. **Use public presets** – Start from canonical use-case presets (e.g. Agentic AI, Enterprise RAG, Regulated Workload) and optionally customize.
4. **Analyze provider/model fit** – Run the filter against the capability catalog and see ranked matches with explainability (“Why this model?”).

This design is derived from:

- **Req 1** – Provider & Model Capability Catalog (schema, enumerations, ProviderEntry/ModelEntry).
- **Req 2** – Join logic (AIStackFilter → ProviderEntry → ModelEntry), MatchResult, scoring.
- **Req 3** – Explainability data model, UI mapping (filter builder → schema, results list, “Why this model?” drill-down).
- **Req 4** – Preset compiler (use-case → filter template), PresetDefinition, preset selection/customization.
- **Req 5** – Change tracking context (snapshots, drift; UI can later show “re-run with current catalog” and drift alerts).

---

## 2. User Flow (High Level)

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Stack Analyzer Page                                                     │
├─────────────────────────────────────────────────────────────────────────┤
│  1. Choose starting point:                                               │
│     [ Use a preset ]  [ Build from scratch ]  [ Load my preset ]         │
│                                                                          │
│  2. If preset: show PresetSelector (cards: Agentic AI, Enterprise RAG,   │
│     Regulated Workload, …). CTA: "Use this preset" → pre-fill FilterBuilder│
│     CTA: "Customize" → open FilterBuilder with preset defaults.          │
│                                                                          │
│  3. Filter Builder (create/edit filters):                                │
│     - Reliability (SLA, multi-region, enterprise SLA)                    │
│     - Security & Compliance (certifications, zero data retention)        │
│     - Architecture (private networking, hybrid)                          │
│     - Model capability (context window, tasks, reasoning, streaming)     │
│     - Performance (latency, streaming)                                   │
│     - Cost (max cost per 1M tokens)                                      │
│     - Lifecycle (version pinning, deprecation notice)                     │
│     - Optimization preferences (weights: reliability, cost, performance)│
│     Actions: [ Save as preset ] [ Run analysis ]                          │
│                                                                          │
│  4. Run analysis:                                                        │
│     - Client (or API) runs join + scoring (catalog may be mock/static).   │
│     - Show AnalysisResultsList: provider, model, score, badges,          │
│       "Why this model?" CTA.                                             │
│                                                                          │
│  5. "Why this model?" drill-down (per match):                            │
│     - Summary, Passed requirements, Tradeoffs, (optional) Raw trace.       │
│                                                                          │
│  6. Save as preset (modal):                                              │
│     - Name, description, target use case.                                 │
│     - Persist to local storage / API (later).                             │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Route & Page

| Item        | Choice |
|------------|--------|
| Route      | `/stack-analyzer` |
| Astro page | `src/pages/stack-analyzer.astro` |
| Layout     | Existing `Layout.astro` (Navbar + Footer). |
| Title      | “Stack Analyzer” / “Analyze provider–model fit” |

The page is mostly a shell: one main Svelte component that owns the workflow state (preset vs scratch, filter state, results, modals).

---

## 4. Components (Svelte 5)

### 4.1 Container (orchestration)

| Component              | Responsibility |
|------------------------|----------------|
| **StackAnalyzerWorkflow.svelte** | Single container. State: `mode` (preset-picker \| filter-builder \| results), `selectedPreset`, `filter`, `results`, `customPresets`. Composes PresetSelector, FilterBuilder, AnalysisResultsList, SavePresetModal, WhyThisModelModal. |

### 4.2 Preset selection & save

| Component              | Responsibility |
|------------------------|----------------|
| **PresetSelector.svelte** | Grid of preset cards (public + “Build from scratch”). Emits `selectPreset(presetId \| null)`. |
| **PresetCard.svelte**     | One card: name, description, “Best for” badge, “Use” / “Customize” buttons. |
| **SavePresetModal.svelte**| Modal: name, description, use case. Emits `save(name, description, useCase)`. Called when user clicks “Save as preset” in FilterBuilder. |

### 4.3 Filter building

| Component              | Responsibility |
|------------------------|----------------|
| **FilterBuilder.svelte** | Form that maps UI controls to `AIStackFilter`-shaped object (see Req 3 UI mapping). Sections: Reliability, Security, Architecture, Model capability, Performance, Cost, Lifecycle, Optimization weights. Props: `initialFilter`, `onChange`, `onRunAnalysis`, `onSavePreset`. |

UI → schema mapping (from Req 3):

- SLA slider → `reliability.min_sla_percent`
- Cost cap input → `cost.max_cost_per_million_tokens_usd`
- Compliance checklist → `security.required_certifications`
- Latency / streaming / context window / tasks etc. → corresponding filter fields.

### 4.4 Analysis results & explainability

| Component                  | Responsibility |
|----------------------------|----------------|
| **AnalysisResultsList.svelte** | Table or cards: provider, model, score, badges (e.g. “Meets SLA”, “Zero data retention”), “Why this model?” button. Props: `results`, `onWhyThisModel(match)`. |
| **WhyThisModelModal.svelte**   | Drill-down for one match: Summary, Passed requirements, Tradeoffs, optional Raw evaluation trace. Props: `match`, `open`, `onClose`. |

---

## 5. Data Shapes (client-side)

Align with requirements; use plain objects/TypeScript interfaces until backend exists.

- **AIStackFilter** – Mirror of backend filter (reliability, security_compliance, architecture, model_capability, performance, cost, lifecycle, optimization_preferences).
- **PresetDefinition** – `{ metadata: { preset_id, name, description, target_use_case, assumptions?, recommended_for? }, filter_template: AIStackFilter }`.
- **ExplainableMatch** – `{ provider_id, model_id, final_score?, summary, provider_evaluation, model_evaluation }` (rule_evaluations with rule_id, category, decision, expected, actual, message).
- **Custom preset** – Same as PresetDefinition; stored in `localStorage` key e.g. `wisestack_custom_presets` (array).

Public presets: in-code constants (e.g. agentic_ai, enterprise_rag, regulated_workload) from Req 4.

---

## 6. Run Analysis (catalog + join)

- **Phase 1 (no backend):** Catalog is a static JSON or in-code list of a few `ProviderEntry` objects. Join and scoring run in the client (or via a serverless function) using the same logic as Req 2; explainability generated per Req 3.
- **Phase 2:** Catalog and evaluate API on backend; page calls API with current filter and displays returned `ExplainableMatch[]`.

---

## 7. Save Custom Preset

- **Phase 1:** Save to `localStorage` (PresetDefinition with a `preset_id` like `custom_<uuid>`). “Load my preset” = dropdown or list of custom presets from localStorage.
- **Phase 2:** API to save/load presets per user/org.

---

## 8. Navigation & Entry

- Add “Stack Analyzer” (or “Analyze stack”) to `Navbar` linking to `/stack-analyzer`.
- Optional: link from dashboard or analyze page: “Analyze provider–model fit”.

---

## 9. File Checklist

| File | Purpose |
|------|--------|
| `docs/design/stackanalyzer.md` | This design plan. |
| `src/pages/stack-analyzer.astro` | Astro page shell. |
| `src/components/StackAnalyzerWorkflow.svelte` | Workflow container. |
| `src/components/PresetSelector.svelte` | Preset grid + “from scratch”. |
| `src/components/PresetCard.svelte` | Single preset card. |
| `src/components/FilterBuilder.svelte` | Filter form → AIStackFilter. |
| `src/components/SavePresetModal.svelte` | Save-as-preset modal. |
| `src/components/AnalysisResultsList.svelte` | Results table/cards + “Why this model?”. |
| `src/components/WhyThisModelModal.svelte` | Explainability drill-down modal. |
| `src/lib/stack-analyzer-types.ts` | Types: AIStackFilter, PresetDefinition, ExplainableMatch, etc. |
| `src/lib/stack-analyzer-presets.ts` | Public preset definitions (constants). |

---

## 10. Out of Scope (this iteration)

- Backend catalog API and real evaluate endpoint (use mock data).
- Drift dashboard / change tracking UI (Req 5); page is ready for “Re-run with current catalog” later.
- Auth-gated custom presets (localStorage only for now).
- Rejected models view (can be added as another section or tab using same explainability model).

---

## 11. Success Criteria

- User can open `/stack-analyzer`, choose a preset or “from scratch”, and see a filter form.
- User can adjust filter fields and run analysis; results list shows matches with scores and “Why this model?”.
- User can open “Why this model?” and see summary, passed rules, and optional trace.
- User can save current filter as a custom preset (stored in localStorage) and later load it to analyze again.
