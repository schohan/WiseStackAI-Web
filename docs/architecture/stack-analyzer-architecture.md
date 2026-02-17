# Stack Analyzer — Layered & Modular Architecture

This document defines a **layered, modular architecture** for the **Stack Analyzer** flow. It preserves the user flows and product design from [Stack Analyzer Design](stackanalyzer.md) and applies the layer and module structure from [WiseStackAI Architecture](wisestackai-architecture.md).

---

## 1. Purpose

The **Stack Analyzer** is a user-facing flow that lets users:

1. **Create filters** – Build provider/model selection criteria (hard constraints + soft preferences) via a filter-builder UI.
2. **Save custom presets** – Persist filter configurations as named presets for reuse.
3. **Use public presets** – Start from canonical use-case presets (e.g. Agentic AI, Enterprise RAG, Regulated Workload) and optionally customize.
4. **Analyze provider/model fit** – Run the filter against the capability catalog and see ranked matches with explainability ("Why this model?").

This architecture aligns Stack Analyzer with:

- **Layered boundaries** – Presentation → Application → Domain → Infrastructure.
- **Modular by capability** – Catalog, Filtering & Ranking, Preset Management (and optionally Auth, Drift later).
- **Schema as substrate** – Core model schema and filter types are the single source of truth.

---

## 2. Architectural Principles

| Principle | Description |
|-----------|-------------|
| **Layered boundaries** | Clear separation: Presentation → Application → Domain → Infrastructure. Dependencies flow inward; domain has no UI or infra dependencies. |
| **Modular by capability** | Vertical slices: Catalog, Filtering & Ranking, Preset Management. Each module has a clear API and ownership. |
| **Schema as substrate** | AIStackFilter, PresetDefinition, ExplainableMatch, and catalog types are the single source of truth. All ranking and filtering operate on this schema. |
| **Explainability by design** | Every analysis result produces structured explainability (summary, passed requirements, tradeoffs). |

---

## 3. High-Level Layer Diagram

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                        PRESENTATION LAYER                                         │
│  Stack Analyzer Page • PresetSelector • FilterBuilder • Results • Modals           │
└─────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                        APPLICATION LAYER (Use Cases)                              │
│  Analyze (evaluate filter) • Preset CRUD (list, get, save)                         │
└─────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                        DOMAIN LAYER                                               │
│  AIStackFilter • PresetDefinition • ExplainableMatch • Scoring • Catalog types    │
└─────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                        INFRASTRUCTURE LAYER                                       │
│  Catalog Store • Preset Store (system + user / localStorage)                       │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Layer Definitions (Stack Analyzer Focus)

### 4.1 Presentation Layer

**Responsibility:** User-facing Stack Analyzer workflow and UI only. No business rules; delegates to Application layer.

| Concern | Description |
|---------|-------------|
| **Entry** | Route `/stack-analyzer`, page shell (Astro), single workflow container |
| **Preset selection** | PresetSelector, PresetCard — choose preset, "Use" / "Customize", or "Build from scratch" |
| **Filter building** | FilterBuilder, EssentialFilters, AdvancedFiltersPanel — map UI to `AIStackFilter` |
| **Results** | AnalysisResultsLayout, FilterSidebar, AnalysisResultsList — ranked list, "Why this model?" CTA |
| **Explainability** | WhyThisModelModal — drill-down: summary, passed requirements, tradeoffs, optional raw trace |
| **Save preset** | SavePresetModal — name, description, use case; triggers Application preset save |

**Contracts:** Uses Application APIs only (e.g. `evaluateFilter(filter, presetId?)`, `listPresets(scope)`, `savePreset(definition)`). No direct access to Domain or Infrastructure.

---

### 4.2 Application Layer (Use Cases)

**Responsibility:** Orchestrate domain and infrastructure to fulfill Stack Analyzer flows.

| Use Case | Inputs | Outputs | Depends On |
|----------|--------|---------|------------|
| **Analyze (evaluate filter)** | AIStackFilter, optional presetId | ExplainableMatch[] | Catalog, Filter/Rank (Domain), Presets |
| **Preset CRUD** | List: scope; Get: id; Save: PresetDefinition | Preset list / single preset / presetId | Preset store (Infra), Domain Preset schema |

#### Analyze use case (steps)

1. Resolve preset (if presetId) → get filter_template and optional scoring weights.
2. Load catalog (from Infrastructure).
3. Apply filter + scoring (Domain) → join filter to catalog, score, sort.
4. Attach explainability per match (Domain).
5. Return ExplainableMatch[] to Presentation.

#### Preset CRUD (Stack Analyzer scope)

- **List:** system presets (in-code or API) + user presets (localStorage Phase 1 / API Phase 2).
- **Get:** by id for "Use" or "Customize".
- **Save:** validate PresetDefinition → persist (localStorage Phase 1 / API Phase 2).

---

### 4.3 Domain Layer

**Responsibility:** Core types and pure logic. No I/O, no UI.

#### 4.3.1 Filter & types

- **AIStackFilter** — reliability, security_compliance, architecture, model_capability, performance, cost, lifecycle, optimization_preferences (mirror of backend filter).
- **PresetDefinition** — `{ metadata: { preset_id, name, description, target_use_case, assumptions?, recommended_for? }, filter_template: AIStackFilter }`.
- **ExplainableMatch** — `{ provider_id, model_id, final_score?, summary, provider_evaluation, model_evaluation }` with rule_evaluations (rule_id, category, decision, expected, actual, message).

#### 4.3.2 Catalog-related types

- **ProviderEntry** / **ModelEntry** (or ModelDescriptor) — as per capability catalog schema.
- **Scoring** — formula: capability_fit × workload_weight − cost_penalty − anti_pattern_penalty − latency_mismatch_penalty (pure function: catalog + filter → scored list).

**Contracts:** Domain types and scoring are pure. No HTTP, no DB; catalog and preset persistence are defined as ports (interfaces), implemented in Infrastructure.

---

### 4.4 Infrastructure Layer

**Responsibility:** Catalog and preset persistence; no business rules.

| Component | Responsibility |
|-----------|----------------|
| **Catalog store** | Provide provider/model records (Phase 1: static JSON or in-code; Phase 2: API/DB). |
| **Preset store** | System presets: in-code constants. User presets: Phase 1 localStorage (e.g. `wisestack_custom_presets`); Phase 2 API. |

**Contracts:** Implements ports used by Application (e.g. CatalogRepository, PresetRepository). No business logic in Infrastructure.

---

## 5. Modular View (Stack Analyzer Modules)

```
┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
│    Catalog &    │ │  Filtering &    │ │    Preset       │
│  Model Intel   │ │    Ranking      │ │  Management     │
├─────────────────┤ ├─────────────────┤ ├─────────────────┤
│ • ProviderEntry │ │ • AIStackFilter │ │ • PresetDefinition│
│ • ModelEntry    │ │ • Join logic    │ │ • System presets │
│ • getCatalog()  │ │ • Scoring      │ │ • Save/Load      │
│                 │ │ • ExplainableMatch│ │ • Discovery UX  │
└─────────────────┘ └─────────────────┘ └─────────────────┘
```

### 5.1 Catalog & Model Intelligence

- **Domain:** Types for provider/model (ProviderEntry, ModelEntry or ModelDescriptor).
- **Application:** Supply catalog to Analyze use case.
- **Infrastructure:** Catalog store (static or API).
- **API:** `getCatalog()`, `getModel(providerId, modelId)`.

### 5.2 Filtering & Ranking

- **Domain:** AIStackFilter, scoring formula, ExplainableMatch.
- **Application:** Evaluate filter against catalog; return ranked ExplainableMatch[].
- **Infrastructure:** None (pure domain) or cached results.
- **API:** `evaluateFilter(filter, presetId?, catalog) → ExplainableMatch[]`.

### 5.3 Preset Management

- **Domain:** PresetDefinition (metadata + filter_template).
- **Application:** List/get/save presets; apply preset to Analyze.
- **Infrastructure:** System presets (in-code); user presets (localStorage or API).
- **API:** `listPresets(scope)`, `getPreset(id)`, `savePreset(definition)`.

---

## 6. User Flow (Preserved from Stack Analyzer Design)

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
│     ┌─────────────────────────────────────────────────────────────────┐ │
│     │  [▼ Advanced Filters] (collapsed by default)                     │ │
│     │  - Reliability, Security & Compliance, Architecture,            │ │
│     │    Model capability, Performance, Lifecycle, Optimization        │ │
│     └─────────────────────────────────────────────────────────────────┘ │
│     Actions: [ Save as preset ] [ Run analysis ]                         │
│                                                                          │
│  4. Run analysis → RESULTS LAYOUT:                                       │
│     ┌──────────────────┐ ┌──────────────────────────────────────────────┐│
│     │ FILTER SIDEBAR   │ │ RESULTS AREA                                 ││
│     │ (collapsible)    │ │ AnalysisResultsList: provider, model, score, ││
│     │ [Re-run] [Hide]  │ │ badges, "Why this model?" CTA.               ││
│     └──────────────────┘ └──────────────────────────────────────────────┘│
│                                                                          │
│  5. "Why this model?" drill-down: Summary, Passed requirements,          │
│     Tradeoffs, (optional) Raw trace.                                      │
│                                                                          │
│  6. Save as preset (modal): Name, description, target use case.           │
│     Persist to localStorage / API (later).                               │
└─────────────────────────────────────────────────────────────────────────┘
```

### 6.1 Filter Prioritization Rationale

| Essential Filter | Why It's Essential |
|------------------|-------------------|
| **Cost (tokens/1M)** | Direct budget impact; often the primary constraint |
| **Modality** | Determines which models are applicable |
| **Usage Style** | Maps to model strengths (summarization, reasoning, coding, RAG) |

Advanced filters (reliability, security, architecture, lifecycle) support progressive refinement after initial results.

### 6.2 Results Page with Filter Sidebar

- **Default:** Sidebar visible on desktop (≥1024px), collapsed on mobile.
- **Toggle:** "☰ Filters" to show/hide sidebar.
- **Re-run:** Change filters in sidebar → "Re-run" → results update in-place without leaving the page.

---

## 7. Route & Page

| Item        | Choice |
|------------|--------|
| Route      | `/stack-analyzer` |
| Astro page | `src/pages/stack-analyzer.astro` |
| Layout     | Existing `Layout.astro` (Navbar + Footer). |
| Title      | "Stack Analyzer" / "Analyze provider–model fit" |

The page is a shell: one main Svelte component (StackAnalyzerWorkflow) that owns workflow state and composes PresetSelector, FilterBuilder, AnalysisResultsLayout, SavePresetModal, WhyThisModelModal.

---

## 8. Components by Layer (Svelte 5 — Presentation Only)

### 8.1 Container (orchestration)

| Component | Responsibility | Layer |
|-----------|----------------|--------|
| **StackAnalyzerWorkflow.svelte** | State: mode (preset-picker \| filter-builder \| results), selectedPreset, filter, results, customPresets. Composes PresetSelector, FilterBuilder, AnalysisResultsLayout, SavePresetModal, WhyThisModelModal. Calls Application APIs (analyze, presets). | Presentation |

### 8.2 Preset selection & save

| Component | Responsibility | Module |
|-----------|----------------|--------|
| **PresetSelector.svelte** | Grid of preset cards (public + "Build from scratch"). Emits `selectPreset(presetId \| null)`. | Preset (discovery) |
| **PresetCard.svelte** | One card: name, description, "Best for" badge, "Use" / "Customize" buttons. | Preset |
| **SavePresetModal.svelte** | Modal: name, description, use case. Emits `save(name, description, useCase)`. Calls Preset API or localStorage. | Preset |

### 8.3 Filter building

| Component | Responsibility | Module |
|-----------|----------------|--------|
| **FilterBuilder.svelte** | Form → AIStackFilter. Essential + Advanced sections. Props: initialFilter, onChange, onRunAnalysis, onSavePreset, compact. | Filtering & Ranking |
| **EssentialFilters.svelte** | Cost, Modality, Usage Style (always visible). | Filtering & Ranking |
| **AdvancedFiltersPanel.svelte** | Collapsible: Reliability, Security, Architecture, Model capability, Performance, Lifecycle, Optimization weights. | Filtering & Ranking |

### 8.4 Results layout with filter sidebar

| Component | Responsibility | Module |
|-----------|----------------|--------|
| **AnalysisResultsLayout.svelte** | Two-column: collapsible filter sidebar + results area. Props: filter, results, onFilterChange, onRerun. | Filtering & Ranking |
| **FilterSidebar.svelte** | Compact FilterBuilder for results page: essential + advanced, "Re-run", hide toggle. | Filtering & Ranking |

### 8.5 Analysis results & explainability

| Component | Responsibility | Module |
|-----------|----------------|--------|
| **AnalysisResultsList.svelte** | Table/cards: provider, model, score, badges, "Why this model?" button. Props: results, onWhyThisModel(match). | Filtering & Ranking |
| **WhyThisModelModal.svelte** | Drill-down: Summary, Passed requirements, Tradeoffs, optional Raw trace. Props: match, open, onClose. | Filtering & Ranking |

---

## 9. Data Shapes (Domain Layer)

- **AIStackFilter** – reliability, security_compliance, architecture, model_capability, performance, cost, lifecycle, optimization_preferences.
- **PresetDefinition** – `{ metadata: { preset_id, name, description, target_use_case, assumptions?, recommended_for? }, filter_template: AIStackFilter }`.
- **ExplainableMatch** – `{ provider_id, model_id, final_score?, summary, provider_evaluation, model_evaluation }` (rule_evaluations with rule_id, category, decision, expected, actual, message).
- **Custom preset** – Same as PresetDefinition; stored in localStorage key e.g. `wisestack_custom_presets` (Phase 1).

Public presets: in-code constants (e.g. agentic_ai, enterprise_rag, regulated_workload).

---

## 10. API Contract (Stack Analyzer)

Application-layer APIs consumed by the Presentation layer. Base path: `/api`.

### 10.1 Analyze (evaluate filter)

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| POST | `/analyze` | Optional | Body: `{ filter: AIStackFilter, presetId? }` | `{ items: ExplainableMatch[] }` |

Used by FilterBuilder/FilterSidebar: send current `filter`; optional `presetId` applies preset scoring.

### 10.2 Presets

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| GET | `/presets` | Optional | Query: `scope=system \| user \| all` | `{ presets: PresetDefinition[] }` |
| GET | `/presets/:id` | Optional | — | `PresetDefinition` |
| POST | `/presets` | Required (Phase 2) | Body: PresetDefinition | `{ presetId }` |

**Phase 1:** System presets in-code; custom presets via localStorage only (no POST /api/presets). **Phase 2:** Custom presets via API.

---

## 11. Data Flow (Stack Analyzer)

### 11.1 Run analysis / Re-run

```
User (filter ± preset) → Presentation: "Run analysis" / "Re-run"
  → Application: Analyze use case (evaluateFilter)
  → Domain: Filter + Scoring + Explainability
  → Infrastructure: Catalog (read)
  → ExplainableMatch[]
  → Presentation: AnalysisResultsLayout, AnalysisResultsList, WhyThisModelModal
```

### 11.2 Preset lifecycle

```
User applies filters → "Save as preset" → SavePresetModal
  → Application: savePreset(definition)
  → Infrastructure: Preset store (localStorage Phase 1 / API Phase 2)

User selects "Use preset" / "Load my preset"
  → Application: listPresets / getPreset
  → Infrastructure: Preset store
  → Presentation: Pre-fill FilterBuilder
```

---

## 12. Run Analysis & Save Preset (Phases)

### 12.1 Run analysis

- **Phase 1 (no backend):** Catalog is static JSON or in-code. Join and scoring run in the client (or serverless) using Domain logic; explainability generated per Domain model.
- **Phase 2:** Catalog and evaluate on backend; page calls `POST /api/analyze` with current filter; display returned `ExplainableMatch[]`.

### 12.2 Save custom preset

- **Phase 1:** Save to localStorage (PresetDefinition with `preset_id` like `custom_<uuid>`). "Load my preset" = list from localStorage.
- **Phase 2:** API to save/load presets per user/org (`POST/GET /api/presets`).

---

## 13. Navigation & Entry

- Add "Stack Analyzer" (or "Analyze stack") to Navbar linking to `/stack-analyzer`.
- Optional: link from dashboard or analyze page: "Analyze provider–model fit".

---

## 14. File Checklist

| File | Purpose | Layer / Module |
|------|---------|----------------|
| `docs/architecture/stack-analyzer-architecture.md` | This document. | — |
| `src/pages/stack-analyzer.astro` | Astro page shell. | Presentation |
| `src/components/StackAnalyzerWorkflow.svelte` | Workflow container. | Presentation |
| `src/components/PresetSelector.svelte` | Preset grid + "from scratch". | Presentation (Preset) |
| `src/components/PresetCard.svelte` | Single preset card. | Presentation (Preset) |
| `src/components/FilterBuilder.svelte` | Filter form → AIStackFilter. | Presentation (Filtering) |
| `src/components/EssentialFilters.svelte` | Essential filters. | Presentation (Filtering) |
| `src/components/AdvancedFiltersPanel.svelte` | Collapsible advanced filters. | Presentation (Filtering) |
| `src/components/AnalysisResultsLayout.svelte` | Results layout with sidebar. | Presentation (Filtering) |
| `src/components/FilterSidebar.svelte` | Compact filter sidebar. | Presentation (Filtering) |
| `src/components/SavePresetModal.svelte` | Save-as-preset modal. | Presentation (Preset) |
| `src/components/AnalysisResultsList.svelte` | Results list + "Why this model?". | Presentation (Filtering) |
| `src/components/WhyThisModelModal.svelte` | Explainability drill-down. | Presentation (Filtering) |
| `src/lib/stack-analyzer-types.ts` | Types: AIStackFilter, PresetDefinition, ExplainableMatch. | Domain |
| `src/lib/stack-analyzer-presets.ts` | Public preset definitions (constants). | Domain / Infra (system presets) |

---

## 15. Out of Scope (this iteration)

- Backend catalog API and real evaluate endpoint (use mock/static data in Phase 1).
- Drift dashboard / change tracking UI; page is ready for "Re-run with current catalog" later.
- Auth-gated custom presets (localStorage only for Phase 1).
- Rejected models view (can be added later using same explainability model).

---

## 16. Success Criteria

- User can open `/stack-analyzer`, choose a preset or "from scratch", and see a filter form with **essential filters visible** and **advanced filters collapsed**.
- User can set cost, modality, and usage style and run analysis quickly.
- User can expand "Advanced Filters" to fine-tune reliability, security, architecture, etc.
- Results page shows a **sidebar with selected filters** (visible by default on desktop, toggleable).
- User can **tweak filters and re-run** analysis without leaving results.
- User can open "Why this model?" and see summary, passed rules, and optional trace.
- User can save current filter as a custom preset (localStorage) and later load it.

---

## 17. Alignment to Parent Architecture

This document is a **Stack Analyzer–focused slice** of [WiseStackAI Architecture](wisestackai-architecture.md):

- **Layers** — Same four layers (Presentation → Application → Domain → Infrastructure) and dependency rule.
- **Modules** — Stack Analyzer uses Catalog & Model Intelligence, Filtering & Ranking, and Preset Management.
- **APIs** — `POST /api/analyze` and `GET/POST /api/presets` match §9.2 and §9.4 of the parent architecture.
- **Component → layer mapping** — Matches parent §10 (Stack Analyzer in the Architecture).

When adding Leaderboard, Simulation, Drift, or Export, extend the Application and Infrastructure layers and plug into the same Domain types and modules as defined in the parent document.
