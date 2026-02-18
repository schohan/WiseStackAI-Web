# Stack Analyzer – Design Plan

## 1. Purpose

The **Stack Analyzer** is a user-facing flow that lets users:

1. **Create filters** – Build provider/model selection criteria (hard constraints + soft preferences) via a filter-builder UI.
2. **Save custom presets** – Persist filter configurations as named presets for reuse.
3. **Use public presets** – Start from canonical use-case presets (e.g. Agentic AI, Enterprise RAG, Regulated Workload) and optionally customize.
4. **Analyze provider/model fit** – Run the filter against the capability catalog and see ranked matches with explainability ("Why this model?").

This design is derived from:

- **Architecture** — [WiseStackAI Architecture](wisestackai-architecture.md): Stack Analyzer is the Presentation-layer flow for filter-based analysis; it uses the Application APIs (e.g. `POST /api/analyze`) and Domain types (AIStackFilter, PresetDefinition, ExplainableMatch). See architecture §10.
- **Req 1** – Provider & Model Capability Catalog (schema, enumerations, ProviderEntry/ModelEntry).
- **Req 2** – Join logic (AIStackFilter → ProviderEntry → ModelEntry), MatchResult, scoring.
- **Req 3** – Explainability data model, UI mapping (filter builder → schema, results list, "Why this model?" drill-down).
- **Req 4** – Preset compiler (use-case → filter template), PresetDefinition, preset selection/customization.
- **Req 5** – Change tracking context (snapshots, drift; UI can later show "re-run with current catalog" and drift alerts).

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
│     ┌─────────────────────────────────────────────────────────────────┐ │
│     │  ESSENTIAL FILTERS (always visible)                              │ │
│     │  - Cost (max cost per 1M tokens, API usage budget)               │ │
│     │  - Modality (text, image, audio, video, code, embedding)         │ │
│     │  - Usage Style (summarization, reasoning/agents, coding,         │ │
│     │    conversation, classification, search/RAG)                     │ │
│     └─────────────────────────────────────────────────────────────────┘ │
│                                                                          │
│     ┌─────────────────────────────────────────────────────────────────┐ │
│     │  [▼ Advanced Filters] (collapsed by default)                     │ │
│     │  - Reliability (SLA, multi-region, enterprise SLA)               │ │
│     │  - Security & Compliance (certifications, zero data retention)   │ │
│     │  - Architecture (private networking, hybrid)                     │ │
│     │  - Model capability (context window, streaming, function calls)  │ │
│     │  - Performance (latency, streaming)                              │ │
│     │  - Lifecycle (version pinning, deprecation notice)               │ │
│     │  - Optimization preferences (weights: reliability, cost, perf)   │ │
│     └─────────────────────────────────────────────────────────────────┘ │
│     Actions: [ Save as preset ] [ Run analysis ]                         │
│                                                                          │
│  4. Run analysis → transition to RESULTS LAYOUT:                         │
│     ┌──────────────────────────────────────────────────────────────────┐│
│     │ ┌──────────────────┐ ┌──────────────────────────────────────────┐││
│     │ │ FILTER SIDEBAR   │ │ RESULTS AREA                             │││
│     │ │ (collapsible)    │ │                                          │││
│     │ │                  │ │ AnalysisResultsList: provider, model,    │││
│     │ │ Essential:       │ │ score, badges, "Why this model?" CTA.    │││
│     │ │ - Cost           │ │                                          │││
│     │ │ - Modality       │ │ User can adjust filters in sidebar and   │││
│     │ │ - Usage Style    │ │ re-run analysis without leaving page.    │││
│     │ │                  │ │                                          │││
│     │ │ [Advanced ▼]     │ │                                          │││
│     │ │ (expand to tweak)│ │                                          │││
│     │ │                  │ │                                          │││
│     │ │ [Re-run]         │ │                                          │││
│     │ │ [◀ Hide sidebar] │ │                                          │││
│     │ └──────────────────┘ └──────────────────────────────────────────┘││
│     └──────────────────────────────────────────────────────────────────┘│
│     Note: Sidebar hidden by default on mobile; toggle via [☰ Filters].  │
│                                                                          │
│  5. "Why this model?" drill-down (per match):                            │
│     - Summary, Passed requirements, Tradeoffs, (optional) Raw trace.     │
│                                                                          │
│  6. Save as preset (modal):                                              │
│     - Name, description, target use case.                                │
│     - Persist to local storage / API (later).                            │
└─────────────────────────────────────────────────────────────────────────┘
```

### 2.1 Filter Prioritization Rationale

The filter UI is designed to **minimize friction** for getting started. Most users primarily care about:

| Essential Filter | Why It's Essential |
|------------------|-------------------|
| **Cost (tokens/1M)** | Direct budget impact; often the primary constraint for API usage |
| **Modality** | Determines which models are even applicable (text vs image vs multimodal) |
| **Usage Style** | Maps to model strengths (summarization, reasoning/agents, coding, RAG) |

Advanced filters (reliability, security, architecture, lifecycle) are important for enterprise/production workloads but can be explored after initial results are shown. This allows:

- **Quick start**: User sets cost + modality + usage style → runs analysis in seconds
- **Progressive refinement**: User reviews results, then expands advanced filters to narrow down

### 2.2 Results Page with Filter Sidebar

When analysis results are displayed, filters remain accessible via a **sidebar** (not hidden):

- **Default state**: Sidebar visible on desktop (≥1024px), collapsed on mobile
- **Toggle**: User can hide/show sidebar via "☰ Filters" button
- **Re-run**: Changing any filter and clicking "Re-run" updates results in-place
- **Benefit**: Encourages iterative exploration without navigating away from results

---

## 3. Route & Page

| Item        | Choice |
|------------|--------|
| Route      | `/stack-analyzer` |
| Astro page | `src/pages/stack-analyzer.astro` |
| Layout     | Existing `Layout.astro` (Navbar + Footer). |
| Title      | "Stack Analyzer" / "Analyze provider–model fit" |

The page is mostly a shell: one main Svelte component that owns the workflow state (preset vs scratch, filter state, results, modals).

---

## 4. Components (Svelte 5)

### 4.1 Container (orchestration)

| Component              | Responsibility |
|------------------------|----------------|
| **StackAnalyzerWorkflow.svelte** | Single container. State: `mode` (preset-picker \| filter-builder \| results), `selectedPreset`, `filter`, `results`, `customPresets`. Composes PresetSelector, FilterBuilder, AnalysisResultsLayout, SavePresetModal, WhyThisModelModal. |

### 4.2 Preset selection & save

| Component              | Responsibility |
|------------------------|----------------|
| **PresetSelector.svelte** | Grid of preset cards (public + "Build from scratch"). Emits `selectPreset(presetId \| null)`. |
| **PresetCard.svelte**     | One card: name, description, "Best for" badge, "Use" / "Customize" buttons. |
| **SavePresetModal.svelte**| Modal: name, description, use case. Emits `save(name, description, useCase)`. Called when user clicks "Save as preset" in FilterBuilder. |

### 4.3 Filter building

| Component              | Responsibility |
|------------------------|----------------|
| **FilterBuilder.svelte** | Form that maps UI controls to `AIStackFilter`-shaped object. Organized into Essential and Advanced sections. Props: `initialFilter`, `onChange`, `onRunAnalysis`, `onSavePreset`, `compact` (boolean, for sidebar mode). |
| **EssentialFilters.svelte** | Sub-component for the 3 primary filters: Cost, Modality, Usage Style. Always visible. |
| **AdvancedFiltersPanel.svelte** | Collapsible panel containing: Reliability, Security, Architecture, Model capability, Performance, Lifecycle, Optimization weights. Collapsed by default. |

#### Essential Filters (always visible)

| UI Control | Schema Field | Notes |
|------------|--------------|-------|
| Cost slider/input | `cost.max_cost_per_million_tokens_usd` | Primary budget constraint |
| Modality checkboxes | `model_capability.modalities[]` | text, image, audio, video, code, embedding |
| Usage style selector | `model_capability.usage_styles[]` | summarization, reasoning, coding, conversation, classification, search_rag |

#### Advanced Filters (collapsed by default)

| Section | UI Controls | Schema Fields |
|---------|-------------|---------------|
| Reliability | SLA slider, multi-region toggle | `reliability.min_sla_percent`, `reliability.multi_region` |
| Security & Compliance | Certification checklist, zero-retention toggle | `security.required_certifications[]`, `security.zero_data_retention` |
| Architecture | Private networking toggle, hybrid toggle | `architecture.private_networking`, `architecture.hybrid_deployment` |
| Model capability | Context window slider, streaming toggle, function calls toggle | `model_capability.min_context_window`, `model_capability.streaming`, `model_capability.function_calling` |
| Performance | Latency cap input | `performance.max_latency_ms` |
| Lifecycle | Version pinning toggle, deprecation notice input | `lifecycle.version_pinning`, `lifecycle.min_deprecation_notice_days` |
| Optimization | Weight sliders (reliability, cost, performance) | `optimization_preferences.weights` |

### 4.4 Results layout with filter sidebar

| Component                  | Responsibility |
|----------------------------|----------------|
| **AnalysisResultsLayout.svelte** | Two-column layout: collapsible filter sidebar (left) + results area (right). Manages sidebar visibility state. Props: `filter`, `results`, `onFilterChange`, `onRerun`. |
| **FilterSidebar.svelte** | Compact version of FilterBuilder for the results page. Shows essential filters, collapsible advanced section, "Re-run" button, and hide/show toggle. Props: `filter`, `onChange`, `onRerun`, `onHide`. |

### 4.5 Analysis results & explainability

| Component                  | Responsibility |
|----------------------------|----------------|
| **AnalysisResultsList.svelte** | Table or cards: provider, model, score, badges (e.g. "Meets SLA", "Zero data retention"), "Why this model?" button. Props: `results`, `onWhyThisModel(match)`. |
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

- **Phase 1:** Save to `localStorage` (PresetDefinition with a `preset_id` like `custom_<uuid>`). "Load my preset" = dropdown or list of custom presets from localStorage.
- **Phase 2:** API to save/load presets per user/org.

---

## 8. Navigation & Entry

- Add "Stack Analyzer" (or "Analyze stack") to `Navbar` linking to `/stack-analyzer`.
- Optional: link from dashboard or analyze page: "Analyze provider–model fit".

---

## 9. File Checklist

| File | Purpose |
|------|--------|
| `docs/design/stackanalyzer.md` | This design plan. |
| `src/pages/stack-analyzer.astro` | Astro page shell. |
| `src/components/StackAnalyzerWorkflow.svelte` | Workflow container. |
| `src/components/PresetSelector.svelte` | Preset grid + "from scratch". |
| `src/components/PresetCard.svelte` | Single preset card. |
| `src/components/FilterBuilder.svelte` | Filter form → AIStackFilter. |
| `src/components/EssentialFilters.svelte` | Essential filters sub-component (Cost, Modality, Usage Style). |
| `src/components/AdvancedFiltersPanel.svelte` | Collapsible advanced filters panel. |
| `src/components/AnalysisResultsLayout.svelte` | Results page layout with sidebar. |
| `src/components/FilterSidebar.svelte` | Compact filter sidebar for results page. |
| `src/components/SavePresetModal.svelte` | Save-as-preset modal. |
| `src/components/AnalysisResultsList.svelte` | Results table/cards + "Why this model?". |
| `src/components/WhyThisModelModal.svelte` | Explainability drill-down modal. |
| `src/lib/stack-analyzer-types.ts` | Types: AIStackFilter, PresetDefinition, ExplainableMatch, etc. |
| `src/lib/stack-analyzer-presets.ts` | Public preset definitions (constants). |

---

## 10. Out of Scope (this iteration)

- Backend catalog API and real evaluate endpoint (use mock data).
- Drift dashboard / change tracking UI (Req 5); page is ready for "Re-run with current catalog" later.
- Auth-gated custom presets (localStorage only for now).
- Rejected models view (can be added as another section or tab using same explainability model).

---

## 11. Success Criteria

- User can open `/stack-analyzer`, choose a preset or "from scratch", and see a filter form with **essential filters visible** and **advanced filters collapsed**.
- User can set cost, modality, and usage style (minimum inputs) and run analysis quickly.
- User can expand "Advanced Filters" to fine-tune reliability, security, architecture, etc.
- Results page shows a **sidebar with selected filters** (visible by default on desktop, toggleable).
- User can **tweak filters and re-run** analysis without navigating away from results.
- User can open "Why this model?" and see summary, passed rules, and optional trace.
- User can save current filter as a custom preset (stored in localStorage) and later load it to analyze again.
