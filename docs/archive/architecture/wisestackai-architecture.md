# WiseStackAI — Modular & Layered Architecture

This document defines a **modular, layered architecture** for the WiseStackAI (StackWise) application. It is derived from and aligned with:

- **Core Model Schema** — Provider–model classification, capability profiles, usage affinity, system traits, constraints
- **User Flows** — Zero-input leaderboard, intent-based refinement, sample upload, simulation, compare & export
- **Complete Requirements** — Logged-in simulation path, credits, persistence, explainability
- **Drift & Presets** — Preset management, drift tracking, baseline snapshots, impact scoring

The architecture supports:

- **Recommendation ranking** and workload matching
- **Simulation-based recommendations** (tokenization, chunking, cost/latency estimation)
- **Explainable results** and architecture validation
- **Preset-based filtering** (system + user presets)
- **Drift tracking** (paid) with baseline snapshots and actionable recommendations

---

## 1. Architectural Principles

| Principle | Description |
|-----------|-------------|
| **Layered boundaries** | Clear separation: Presentation → Application → Domain → Infrastructure. Dependencies flow inward; domain has no UI or infra dependencies. |
| **Modular by capability** | Vertical and horizontal slices: Catalog, Filtering/Ranking, Simulation, Presets, Drift, Auth/Entitlements, Export. Each module has a clear API and ownership. |
| **Schema as substrate** | The Core Model Schema (ModelDescriptor, ModalityProfile, CapabilityProfile, etc.) is the single source of truth for provider–model intelligence. All ranking, filtering, and drift logic operates on this schema. |
| **Explainability by design** | Every recommendation and drift event produces structured explainability (summary, tradeoffs, passed/eliminated reasons). |
| **Preset-centric operations** | Leaderboards, simulations, and drift evaluation are always contextualized by a preset (filters, policies, scoring weights, drift thresholds). |

---

## 2. High-Level Layer Diagram

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                        PRESENTATION LAYER                                         │
│  Web UI • Workflows (Leaderboard, Refine, Upload, Compare, Export, Drift Dashboard)│
└─────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                        APPLICATION LAYER (Use Cases)                              │
│  Leaderboard • Simulation • Ranking • Compare • Export • Drift Evaluation         │
└─────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                        DOMAIN LAYER                                               │
│  Model Schema • Presets • Filters • Scoring • Drift Model • Explainability        │
└─────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                        INFRASTRUCTURE LAYER                                       │
│  Catalog Store • Auth • Credits • Persistence • Ingestion • Notifications         │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Layer Definitions

### 3.1 Presentation Layer

**Responsibility:** User-facing workflows and UI only. No business rules; delegates to Application layer.

| Concern | Description |
|---------|-------------|
| **Entry** | Landing, workload selector, leaderboard view |
| **Refinement** | Intent form (workload, priority, scale), optional guided questions |
| **Sample upload** | Multi-file upload, format handling, auth gate |
| **Results** | Ranked list, “Why this model?”, compare view (side-by-side, scenario toggles) |
| **Export** | PDF, architecture diagram, JSON spec, IaC stub |
| **Stack Analyzer** | Preset selector, filter builder (essential + advanced), results with filter sidebar, save preset. See [Stack Analyzer design](stackanalyzer.md) and §10 below. |
| **Drift (paid)** | Drift dashboard, timeline, severity heatmap, event detail (before/after, recommended actions) |

**Contracts:** Uses Application layer APIs (e.g. `getLeaderboard(workloadType)`, `runSimulation(inputs)`, `getDriftEvents(deploymentId)`). No direct access to Domain or Infrastructure.

---

### 3.2 Application Layer (Use Cases)

**Responsibility:** Orchestrate domain and infrastructure to fulfill user flows. One use case per workflow.

| Use Case | Inputs | Outputs | Depends On |
|----------|--------|---------|------------|
| **Leaderboard** | Workload type, optional preset | Ranked provider/model list with summary | Catalog, Filter/Rank, Presets |
| **Intent-based ranking** | Workload, priority, scale | Re-ranked list | Catalog, Filter/Rank, Presets |
| **Simulation** | Use case, priority, uploaded samples (auth) | SimulationScore per (provider, model), explainability | Catalog, Simulation Engine, Filter/Rank, Credits |
| **Compare & decide** | Selected models (max 3), scenario toggles | Updated cost/latency, decision support | Catalog, Scoring |
| **Export** | Selection, format | PDF / diagram / JSON / IaC | Domain explainability, templates |
| **Drift evaluation** | TrackedDeployment, baseline snapshot | DriftEvent list, severity, recommended actions | Catalog, Drift service, Presets |
| **Preset CRUD** | Preset definition (name, filter, policies, drift thresholds) | Saved/loaded preset | Preset store, Domain Preset schema |

**Contracts:** Application services call Domain services and Infrastructure ports. No UI or framework types in Application layer.

#### 3.2.1 Application Use Case Detail

| Use Case | Steps (orchestration) | Failures / edge cases |
|----------|------------------------|------------------------|
| **Leaderboard** | Resolve preset (if any) → load catalog → apply filter + scoring weights → sort by score → attach explainability per match → return list. | Empty catalog; preset not found; return top N with summary. |
| **Intent-based ranking** | Same as Leaderboard with workload + priority + scale mapped to filter and scoring weights (e.g. “lowest cost” increases cost weight). | Same as Leaderboard. |
| **Simulation** | Auth check → credit check → normalize/upload samples → run simulation pipeline (tokenize, chunk, estimate) → apply filter + score → rank → attach “why for your data” explainability → debit credits → persist run (optional) → return results. | Insufficient credits; invalid samples; size limits; ephemeral storage TTL. |
| **Compare & decide** | Load selected models (max 3) from catalog → apply scenario toggles (e.g. +2× usage, region change) → recompute cost/latency (domain) → return comparison payload. | Missing model; invalid scenario. |
| **Export** | Build summary from selection + explainability → check export entitlement → generate artifact (PDF/diagram/JSON/IaC) → return download or URL. | Format not supported; paid tier required. |
| **Drift evaluation** | Load TrackedDeployment + baseline snapshot → run drift detection (infra) → for each change, run impact scoring (domain, preset) → aggregate DriftEvents → apply action rules (Notify/Suggest/…) → return events + recommendations. | No baseline; preset deleted; drift service unavailable. |
| **Preset CRUD** | **Create:** validate PresetDefinition → persist (user/org scope). **Read:** list/get by id, filter by scope. **Update:** version and replace. **Delete:** soft-delete or revoke; ensure no active drift tracking depends on it. | Name collision; quota; immutable system presets. |

---

### 3.3 Domain Layer

**Responsibility:** Core business rules, schemas, and pure logic. No I/O, no UI.

#### 3.3.1 Core Model Schema (from requirements)

- **ModelDescriptor** — model_id, provider, version, lifecycle, modality, capabilities, usage_affinity, system_traits, constraints
- **ModalityProfile** — input/output (text, image, audio, video, embeddings)
- **CapabilityProfile** — scored dimensions (reasoning, summarization, extraction, etc.)
- **UsageAffinityProfile** — primary/secondary/anti_patterns (UsagePattern)
- **SystemTraitProfile** — latency_class, throughput_class, cost_class, context_window, determinism
- **ConstraintProfile** — regions, data_retention, training_usage, rate_limits
- **Derived model type** — text_generator | embedding_model | multimodal_generator | vision_only | speech_model (derived from modality, not stored)

#### 3.3.2 Filter & Policy

- **AIStackFilter** (or equivalent) — reliability, security_compliance, architecture, model_capability, performance, cost, lifecycle, optimization_preferences
- **Policy** — constraints and guardrails applied during ranking and drift
- **Scoring** — formula: capability_fit × workload_weight − cost_penalty − anti_pattern_penalty − latency_mismatch_penalty

#### 3.3.3 Preset

- **Preset** — preset_id, owner (SYSTEM | USER), base_use_case, filters[], policies[], scoring_weights, drift_thresholds
- **PresetDefinition** — metadata (preset_id, name, description, target_use_case) + filter_template
- System presets: immutable, versioned. User presets: reusable in leaderboard, simulation, drift.

#### 3.3.4 Drift (domain model)

- **TrackedDeployment** — customer_id, provider_id, model_id, filter_id, policy_id, preset_id, baseline_snapshot_id, tracking_start_time
- **Baseline snapshot** — provider metadata, model capabilities, pricing, benchmarks, use-case assumptions
- **DriftEvent** — type, severity (LOW|MEDIUM|HIGH|CRITICAL), violated_constraints[], estimated_cost_impact, recommended_actions[]
- **Drift categories** — Provider (SLA, pricing, region, compliance, API, governance), Model (performance, quality, cost, capabilities, context, version), Capability/semantic (RAG, multimodal, safety, memory)
- **Impact semantics** — “What changed?”, “Does it matter for this customer?”, “Does it violate policy/SLA?”, “What should we do?”

#### 3.3.5 Explainability

- **ExplainableMatch** — provider_id, model_id, final_score, summary, provider_evaluation, model_evaluation (rule_evaluations: rule_id, category, decision, expected, actual, message)
- **SimulationScore** — capability_fit_score, estimated_monthly_cost, latency_class, scalability_risk, rejection_reasons[]

**Contracts:** Domain types and functions are pure where possible. No HTTP, no DB; interfaces (ports) for catalog and persistence are defined here, implemented in Infrastructure.

---

### 3.4 Infrastructure Layer

**Responsibility:** Persistence, external APIs, auth, credits, ingestion, notifications.

| Component | Responsibility |
|-----------|----------------|
| **Catalog store** | Provider/model records conforming to Core Model Schema; versioned for drift baseline |
| **Preset store** | System + user presets; versioning; org-scoped for paid |
| **Auth** | Identity, session; gates for simulation and drift |
| **Credits & billing** | Credit consumption per simulation run; paid tier for export, drift, larger samples |
| **Simulation pipeline** | Tokenization (multi-provider), chunking simulation, embedding/storage estimation, then filter → score → rank (or call Application/domain scoring) |
| **Ingestion** | Crawled benchmarks, pricing, docs — populates catalog and keeps baseline/drift comparison data |
| **Drift detection** | Compares current catalog (and optional external signals) to baseline; produces DriftEvents; invokes impact scoring (domain) |
| **Notifications** | Alerts (Slack, email) for drift actions (Notify, Suggest, Simulate, Lock, Approve) |
| **Export generation** | PDF, diagram, JSON, IaC artifact generation (templates + data) |

**Contracts:** Implements ports defined in Domain/Application (e.g. CatalogRepository, PresetRepository, SimulationRunner, DriftDetector). No business rules in Infrastructure; it only adapts external systems to domain shapes.

---

## 4. Modular View (Horizontal Slices)

Modules are **capability-based vertical slices** that can span layers. Each module has a clear API and ownership.

```
┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
│    Catalog &    │ │  Filtering &    │ │   Simulation    │ │    Preset       │
│  Model Intel   │ │    Ranking      │ │    Engine       │ │  Management     │
├─────────────────┤ ├─────────────────┤ ├─────────────────┤ ├─────────────────┤
│ • ModelDescriptor│ │ • AIStackFilter │ │ • Tokenization  │ │ • Preset schema │
│ • Ingestion     │ │ • Join logic    │ │ • Chunking      │ │ • System/User   │
│ • Baseline      │ │ • Scoring       │ │ • Cost/latency  │ │ • Save/Load     │
│   snapshots     │ │ • Explainability│ │ • Fit validation│ │ • Discovery UX  │
└─────────────────┘ └─────────────────┘ └─────────────────┘ └─────────────────┘

┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
│  Drift Tracking │ │ Auth &          │ │  Export &       │
│  (Paid)         │ │ Entitlements    │ │  Reporting      │
├─────────────────┤ ├─────────────────┤ ├─────────────────┤
│ • TrackedDeploy │ │ • Anonymous/    │ │ • PDF summary   │
│ • DriftEvent    │ │   Free/Paid     │ │ • Arch diagram  │
│ • Impact score  │ │ • Credits       │ │ • JSON spec     │
│ • Actions       │ │ • Gates         │ │ • IaC stub      │
└─────────────────┘ └─────────────────┘ └─────────────────┘
```

### 4.1 Catalog & Model Intelligence

- **Domain:** ModelDescriptor and related profiles; derived model type.
- **Application:** Supply catalog to leaderboard, simulation, and drift.
- **Infrastructure:** Catalog store, ingestion pipeline, baseline snapshot storage.
- **API:** `getCatalog()`, `getModel(providerId, modelId)`, `getBaselineSnapshot(snapshotId)`.

### 4.2 Filtering & Ranking

- **Domain:** AIStackFilter, scoring formula, explainability structure (ExplainableMatch).
- **Application:** Apply filter + preset to catalog; return ranked ExplainableMatch[].
- **Infrastructure:** None (pure domain) or cached ranking results.
- **API:** `evaluateFilter(filter, preset, catalog) → ExplainableMatch[]`.

### 4.3 Simulation Engine

- **Domain:** SimulationScore, capability fit, rejection_reasons.
- **Application:** Run simulation (samples + use case + priority) → SimulationScore per (provider, model); consume credits.
- **Infrastructure:** Tokenization, chunking, embedding/storage estimation; then filter/score/rank.
- **API:** `runSimulation(samples, useCase, priority) → SimulationResult` (ranked + explainability).

**Simulation pipeline (infrastructure, ordered):**

1. **Normalize documents** — Parse uploaded files (PDF, DOCX, CSV, audio, etc.) into a uniform document representation; extract text/metadata.
2. **Tokenize per model** — For each candidate provider/model, run tokenizer (or estimator) to get token counts per document and total.
3. **Chunking simulation** — Apply chunking strategies (size, overlap) and compute chunk counts; respect model context limits.
4. **Embedding & storage estimation** — For embedding models: dimensions, vector count, approximate storage footprint; for RAG: retrieval fan-out assumptions.
5. **Apply provider filters** — Hard filters (region, compliance, SLA) from preset/filter; eliminate non-matching providers.
6. **Apply model filters** — Modality, usage affinity, capability thresholds; eliminate non-matching models.
7. **Score & rank** — Domain scoring (capability_fit × workload_weight − cost_penalty − anti_pattern_penalty − latency_mismatch_penalty); attach rejection_reasons for eliminated candidates; produce SimulationScore per (provider, model) and explainability.
8. **Persist run (optional)** — Store run metadata + derived usage profile for “re-run with updated catalog” and history.

### 4.4 Preset Management

- **Domain:** Preset, PresetDefinition, drift_thresholds.
- **Application:** CRUD presets; apply preset to leaderboard/simulation/drift.
- **Infrastructure:** Preset store (system + user), versioning.
- **API:** `listPresets(scope)`, `getPreset(id)`, `savePreset(definition)`, `applyPreset(id, context)`.

### 4.5 Drift Tracking

- **Domain:** TrackedDeployment, DriftEvent, severity, recommended_actions.
- **Application:** Evaluate drift for a deployment; return events and actions.
- **Infrastructure:** Drift detection (compare current vs baseline), notification delivery.
- **API:** `trackDeployment(config)`, `getDriftEvents(deploymentId)`, `evaluateImpact(event, preset)`.

### 4.6 Auth & Entitlements

- **Domain:** User state (Anonymous, Logged-in Free, Logged-in Paid); entitlement rules.
- **Application:** Gate simulation and drift; enforce credits and export tier.
- **Infrastructure:** Auth provider, credit/billing system.
- **API:** `requireAuth()`, `consumeCredits(amount, reason)`, `canAccessDrift(user)`, `canExport(user)`.

### 4.7 Export & Reporting

- **Domain:** Explainability and comparison data structures.
- **Application:** Build export payload from selection + scenario.
- **Infrastructure:** PDF/diagram/JSON/IaC generation.
- **API:** `exportDecisionSummary(format, selection, options)`.

---

## 5. Data Flow Summary

### 5.1 Leaderboard (zero-input or intent-based)

```
User (workload type ± preset)
  → Application: Leaderboard use case
  → Domain: Filter + Preset + Scoring
  → Infrastructure: Catalog (read)
  → Ranked ExplainableMatch[]
  → Presentation: Leaderboard view
```

### 5.2 Simulation (logged-in)

```
User (samples, use case, priority) → Auth gate
  → Application: Simulation use case
  → Infrastructure: Tokenize, chunk, estimate; Catalog (read); Credits (debit)
  → Domain: Filter + Score + Explainability
  → SimulationScore[] + explainability
  → Presentation: Ranked results + “Why this worked for your data”
```

### 5.3 Drift (paid)

```
Baseline snapshot + TrackedDeployment
  → Infrastructure: Drift detection (current vs baseline)
  → Domain: Impact scoring (preset, drift_thresholds)
  → DriftEvent[] + recommended_actions
  → Application: Notify / Suggest / Simulate / Lock / Approve
  → Presentation: Drift dashboard, event detail
```

### 5.4 Preset lifecycle

```
User applies filters → Save as preset (PresetDefinition)
  → Application: SavePreset
  → Infrastructure: Preset store (user)
Preset used in Leaderboard / Simulation / Drift
  → Application: ApplyPreset(id)
  → Domain: Filter + policies + drift_thresholds
```

---

## 6. Cross-Cutting Concerns

| Concern | Where it lives | Notes |
|---------|----------------|-------|
| **Explainability** | Domain (structure) + Application (population) | Every recommendation and drift event carries explainability payload. |
| **Preset context** | Domain + all ranking/drift use cases | Ranking and drift severity are always relative to a preset. |
| **Credits** | Infrastructure (billing) + Application (gates) | Consumed per simulation run; export/drift gated by tier. |
| **Auth** | Infrastructure (identity) + Application (gates) | Simulation and drift require auth; leaderboard can be anonymous. |
| **Versioning** | Catalog (baseline snapshots), Presets | Enables “re-run with current catalog” and drift comparison. |

---

## 7. Technology-Neutral Mapping

| Layer | Possible implementations |
|-------|--------------------------|
| **Presentation** | Svelte 5 (Astro pages), Stack Analyzer components, workflow containers |
| **Application** | Use-case services (TS/Node or backend service) |
| **Domain** | TypeScript/Pydantic schemas, pure scoring and impact functions |
| **Infrastructure** | DB (catalog, presets, baselines), Auth (e.g. Clerk), queue/jobs (simulation, drift detection), blob (samples ephemeral) |

---

## 8. Alignment to Requirements

| Requirement doc | Architecture reflection |
|-----------------|-------------------------|
| **1. core-model-schema** | Domain: ModelDescriptor, all profiles; derived type; scoring formula; architecture validation rules. |
| **2.user-flows** | Presentation: workflows; Application: Leaderboard, Refine, Compare, Export; Domain: explainability structure. |
| **3. complete-req** | Application: Simulation use case; Infrastructure: simulation pipeline, auth, credits; Domain: SimulationScore, explainability. |
| **4. drift** | Domain: TrackedDeployment, DriftEvent, preset-based impact; Application: Drift evaluation; Infrastructure: drift detection, notifications; Preset module: drift_thresholds. |

---

## 9. API Contract (REST)

All endpoints below are **Application-layer** APIs consumed by the Presentation layer. Base path assumed: `/api` (e.g. `GET /api/leaderboard`). Auth: session or Bearer token where required.

### 9.1 Leaderboard & Ranking

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| GET | `/leaderboard` | Optional | Query: `workload` (required), `presetId?`, `limit?` | `{ items: ExplainableMatch[], summary?: string }` |
| POST | `/rank` | Optional | Body: `{ workload, priority?, scale?, presetId? }` | `{ items: ExplainableMatch[] }` |

### 9.2 Stack Analyzer (Evaluate Filter)

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| POST | `/analyze` | Optional | Body: `{ filter: AIStackFilter, presetId? }` | `{ items: ExplainableMatch[] }` |

Used by the Stack Analyzer page: FilterBuilder/FilterSidebar send `filter`; optional `presetId` pre-fills and applies preset scoring/drift_thresholds.

### 9.3 Simulation

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| POST | `/simulation/run` | Required | Body: `{ useCase, priority, sampleIds[] }` (samples already uploaded) | `{ runId, items: SimulationScore[], explainability }` |
| GET | `/simulation/runs` | Required | Query: `limit?` | `{ runs: { runId, createdAt, useCase, itemCount }[] }` |
| GET | `/simulation/runs/:runId` | Required | — | `{ runId, items, explainability, inputs }` |
| POST | `/simulation/upload` | Required | Multipart: files | `{ sampleIds[] }` (ephemeral; TTL per policy) |

### 9.4 Presets

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| GET | `/presets` | Optional | Query: `scope=system \| user \| all` | `{ presets: PresetDefinition[] }` |
| GET | `/presets/:id` | Optional | — | `PresetDefinition` |
| POST | `/presets` | Required (user) | Body: `PresetDefinition` (metadata + filter_template) | `{ presetId }` |
| PATCH | `/presets/:id` | Required (owner) | Body: partial PresetDefinition | `PresetDefinition` |
| DELETE | `/presets/:id` | Required (owner) | — | 204 |

### 9.5 Drift (Paid)

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| POST | `/drift/track` | Paid | Body: `TrackedDeployment` | `{ deploymentId, baselineSnapshotId }` |
| GET | `/drift/deployments` | Paid | — | `{ deployments: TrackedDeployment[] }` |
| GET | `/drift/deployments/:id/events` | Paid | Query: `since?` | `{ events: DriftEvent[] }` |
| POST | `/drift/deployments/:id/actions` | Paid | Body: `{ eventId, action: "notify" \| "suggest" \| "simulate" \| "lock" \| "approve" }` | 200 |

### 9.6 Compare & Export

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| POST | `/compare` | Optional | Body: `{ modelIds: [providerId, modelId][], scenario? }` | `{ comparison: CompareRow[] }` |
| POST | `/export` | Paid (export tier) | Body: `{ format: "pdf" \| "diagram" \| "json" \| "iac", selection, options? }` | `{ url }` or blob |

### 9.7 Catalog (read-only for UI)

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| GET | `/catalog` | Optional | Query: `providerId?`, `modality?` | `{ providers: ProviderEntry[] }` or model list |
| GET | `/catalog/providers/:providerId/models/:modelId` | Optional | — | `ModelDescriptor` (or 404) |

---

## 10. Stack Analyzer in the Architecture

The **Stack Analyzer** (`/stack-analyzer`) is the primary Presentation-layer flow for “analyze provider–model fit” using filters and presets. It maps onto the layered architecture and modules as follows.

### 10.1 Layer Mapping

| Stack Analyzer concern | Layer | Module |
|------------------------|--------|--------|
| Route, page shell, workflow state (mode, filter, results) | Presentation | — |
| PresetSelector, PresetCard, FilterBuilder, EssentialFilters, AdvancedFiltersPanel | Presentation | Preset (discovery), Filtering & Ranking (filter shape) |
| “Run analysis” / “Re-run” | Presentation → Application | Filtering & Ranking |
| AnalysisResultsLayout, FilterSidebar, AnalysisResultsList, WhyThisModelModal | Presentation | Filtering & Ranking (explainability) |
| SavePresetModal, “Save as preset” | Presentation → Application | Preset Management |
| Data shapes: AIStackFilter, PresetDefinition, ExplainableMatch | Domain (types) | Filtering & Ranking, Preset |
| Catalog + evaluate (Phase 1 static / Phase 2 API) | Application + Infrastructure | Catalog, Filtering & Ranking |

### 10.2 API Usage from Stack Analyzer

- **Run analysis / Re-run:** `POST /api/analyze` with current `filter` and optional `presetId`. Response `ExplainableMatch[]` drives AnalysisResultsList and WhyThisModelModal.
- **Load presets:** `GET /api/presets?scope=system` for public presets; `GET /api/presets?scope=user` for custom (when auth exists). Phase 1 can use in-code presets + `localStorage` for custom.
- **Save preset:** `POST /api/presets` with PresetDefinition (Phase 2); Phase 1 uses `localStorage` only.

### 10.3 Component → Architecture Alignment

| Component (see stackanalyzer.md) | Responsibility in architecture |
|----------------------------------|--------------------------------|
| **StackAnalyzerWorkflow.svelte** | Presentation container; holds mode, filter, results, customPresets; calls Application APIs (analyze, presets). |
| **FilterBuilder.svelte** / **FilterSidebar.svelte** | Build and edit `AIStackFilter` (Domain); emit run/save to Application. |
| **AnalysisResultsList.svelte** / **WhyThisModelModal.svelte** | Render `ExplainableMatch[]` (Domain); no business logic. |
| **PresetSelector.svelte** / **PresetCard.svelte** | List/apply presets (Preset module); “Use”/“Customize” apply preset to filter state. |
| **SavePresetModal.svelte** | Collect name/description/use case; call Preset API or localStorage. |

### 10.4 Phases and Backend

- **Phase 1 (no backend):** Catalog and evaluate run in client (or serverless) with static catalog; custom presets in `localStorage`. Stack Analyzer is self-contained; same Domain types (AIStackFilter, PresetDefinition, ExplainableMatch).
- **Phase 2:** Catalog and `POST /api/analyze` on backend; custom presets via `POST/GET /api/presets`. Stack Analyzer switches to API calls; “Re-run with current catalog” and drift (Req 5) can hook into same endpoints and Drift module later.

This keeps the Stack Analyzer design document and the architecture document **consistent**: one describes UI and components; the other assigns them to layers and modules and specifies the APIs they use.

---

## 11. Out of Scope (this document)

- Detailed UI wireframes (see Stack Analyzer design and user-flows).
- Specific database schema or deployment topology (to be defined in infra docs).

---

## 12. Next Steps

1. **Implement API** — Backend routes for `/api/leaderboard`, `/api/analyze`, `/api/presets`, `/api/simulation/*`, `/api/drift/*`, `/api/compare`, `/api/export`, `/api/catalog`.
2. **Domain implementation** — Pydantic/TS types for ModelDescriptor and Preset; scoring and impact functions.
3. **Simulation pipeline** — Implement tokenization, chunking, and estimation steps; plug into Filter/Rank.
4. **Drift detection pipeline** — Scheduled comparison of catalog vs baseline; emit DriftEvents; integrate with Preset impact scoring.

---

## 13. Step-by-Step Implementation Roadmap (Suggestions)

The following is a **suggestion-only** roadmap to implement the architecture in small, testable modules. Implement in dependency order: Domain → Infrastructure (with mocks) → Application → Presentation. Each step should be code-complete and testable before moving on.

### 13.1 Guiding Principles

- **One layer at a time** — Prefer finishing Domain for a module before adding Infrastructure or Application that depends on it.
- **Vertical slices over horizontal** — Deliver one thin end-to-end path (e.g. “analyze with static catalog”) before broadening (e.g. leaderboard, simulation, drift).
- **Test at boundaries** — Unit-test Domain (pure functions, types); integration-test Application with fake or in-memory Infrastructure; E2E or component tests for Presentation against a real or mocked API.
- **Mock before real** — Use in-memory or static implementations (e.g. static JSON catalog, localStorage presets) before introducing DB, auth, or external services.
- **Document each step** — Keep a short checklist per step: “what was added,” “how to run tests,” “how to try it in the UI (if applicable).”

---

### 13.2 Phase 0: Foundation (Domain + Types Only)

**Goal:** Establish shared types and pure domain logic with no I/O. Everything here is unit-testable without a server or UI.

| Step | What to implement | How to test | Depends on |
|------|-------------------|-------------|------------|
| 0.1 | **Core model types** — ModelDescriptor and all profiles (Modality, Capability, UsageAffinity, SystemTrait, Constraint) from the Core Model Schema doc. Add a small helper to derive model type from modality. | Unit tests: type validation, derived-type logic for a few example models. | None |
| 0.2 | **Filter types** — AIStackFilter (all sections: cost, modality, usage style, reliability, security, architecture, model capability, performance, lifecycle, optimization). PresetDefinition (metadata + filter_template). | Unit tests: filter object creation, preset shape validation. | 0.1 |
| 0.3 | **Explainability types** — ExplainableMatch, rule_evaluations, SimulationScore, rejection_reasons. | Unit tests: build sample explainability payloads. | 0.1 |
| 0.4 | **Scoring (pure)** — Single function: given catalog (array of model descriptors), filter, and optional preset weights, compute score per provider/model and return a sorted list with explainability. No I/O. | Unit tests: fixed catalog + filter → deterministic ranking and explainability strings. | 0.1, 0.2, 0.3 |
| 0.5 | **Drift types only** — TrackedDeployment, DriftEvent, severity enum, recommended_actions. Impact scoring (pure): given a drift diff and preset drift_thresholds, return severity and recommended actions. No detection yet. | Unit tests: mock “what changed” + preset → severity and actions. | 0.2, 0.3 |

**Exit criterion:** All domain types and pure scoring/impact functions are in place and covered by tests. No HTTP, no DB, no UI.

---

### 13.3 Phase 1: Static Catalog + Stack Analyzer (First Vertical Slice)

**Goal:** User can open Stack Analyzer, pick a preset or build a filter, “run analysis,” and see ranked results with “Why this model?” using a **static catalog** and **client-side or serverless** evaluate. Presets: in-code system presets + localStorage for custom.

| Step | What to implement | How to test | Depends on |
|------|-------------------|-------------|------------|
| 1.1 | **Catalog in memory** — Infrastructure: “catalog store” that reads from a static JSON file or in-code array of ModelDescriptor-shaped objects. API: getCatalog(), getModel(providerId, modelId). | Unit/integration: load catalog, query by provider/model. | Phase 0 |
| 1.2 | **Evaluate (Application)** — Single use case: evaluateFilter(filter, presetId?, catalog) → call Domain scoring with catalog + filter (and preset weights if presetId given); return ExplainableMatch[]. | Integration test: static catalog + filter → ranked list + explainability. | 0.4, 1.1 |
| 1.3 | **Presets in memory + localStorage** — System presets: in-code PresetDefinition list. Custom: save/load PresetDefinition from localStorage (key e.g. wisestack_custom_presets). No auth. | Unit test: apply preset by id (system); integration: save then load custom preset. | 0.2, 1.1 |
| 1.4 | **API surface for analyze** — Either (A) a serverless/API route POST /api/analyze that receives filter + optional presetId and returns ExplainableMatch[], or (B) same logic in the client that imports catalog + evaluate. Prefer (A) if you want a single contract for later. | Request/response test: POST with filter → 200 and body shape. | 1.2, 1.3 |
| 1.5 | **Stack Analyzer UI** — Page /stack-analyzer, PresetSelector, FilterBuilder (essential + advanced), “Run analysis” calling evaluate (or /api/analyze), AnalysisResultsLayout + FilterSidebar, AnalysisResultsList, WhyThisModelModal, SavePresetModal (localStorage). | Manual or E2E: open page → select preset or set filter → run → see results → “Why this model?” → save as preset. | 1.4 |

**Exit criterion:** User can complete the full Stack Analyzer flow with static data and no backend DB. Re-run and save/load custom presets work.

---

### 13.4 Phase 2: Leaderboard + Optional Backend Catalog

**Goal:** Add leaderboard by workload (and optional preset); optionally move catalog to a real backend and serve it via GET /api/catalog.

| Step | What to implement | How to test | Depends on |
|------|-------------------|-------------|------------|
| 2.1 | **Workload → filter mapping** — Domain or Application: map workload type (and optional priority/scale) to an AIStackFilter or preset id. | Unit test: workload + priority → filter or preset id. | Phase 0 |
| 2.2 | **Leaderboard use case** — Application: getLeaderboard(workload, presetId?, limit) → load catalog → resolve preset → evaluate → return top N. | Integration test: same as 1.2 with workload instead of raw filter. | 1.2, 2.1 |
| 2.3 | **GET /api/leaderboard and GET /api/catalog** — Expose leaderboard and catalog read. Catalog can still be static file or DB later. | API tests: GET /api/leaderboard?workload=RAG, GET /api/catalog. | 1.1, 2.2 |
| 2.4 | **Leaderboard UI** — Landing or dedicated page: workload selector → call /api/leaderboard → show ranked cards with summary; link to “Analyze stack” (/stack-analyzer). | Manual or E2E: select workload → see leaderboard → navigate to Stack Analyzer. | 2.3 |

**Exit criterion:** Leaderboard flow works; catalog can be switched from static to backend without changing Application or UI contract.

---

### 13.5 Phase 3: Auth + Presets API

**Goal:** Introduce auth (e.g. Clerk or similar); move custom presets from localStorage to GET/POST /api/presets with user scope.

| Step | What to implement | How to test | Depends on |
|------|-------------------|-------------|------------|
| 3.1 | **Auth provider** — Infrastructure: login/signup, session, user id. Application: requireAuth() that returns user or throws. | Integration: protected route returns 401 when unauthenticated. | — |
| 3.2 | **Preset store (persistence)** — Infrastructure: save/load presets by user id (DB or serverless store). GET /api/presets?scope=user|system|all, POST /api/presets, GET/PATCH/DELETE /api/presets/:id. | API tests: create preset → list → get → update → delete. | Phase 0, 3.1 |
| 3.3 | **Stack Analyzer preset usage** — When logged in, load user presets from API; “Save as preset” POSTs to API. Fallback to localStorage for anonymous if desired. | E2E or manual: login → save preset → reload → preset appears; list “My presets.” | 1.5, 3.2 |

**Exit criterion:** Logged-in users have presets persisted server-side; Stack Analyzer and Leaderboard can use them.

---

### 13.6 Phase 4: Simulation (Upload + Run + Credits)

**Goal:** Logged-in user can upload samples, run simulation (tokenize/chunk/estimate → filter → score), consume credits, and see simulation-specific explainability.

| Step | What to implement | How to test | Depends on |
|------|-------------------|-------------|------------|
| 4.1 | **Sample upload (ephemeral)** — Infrastructure: accept multipart upload, store files temporarily (blob or temp storage), return sampleIds; TTL or delete-after-use policy. POST /api/simulation/upload. | Integration: upload file → get sampleIds; verify cleanup after TTL. | 3.1 |
| 4.2 | **Tokenization + chunking (simplified)** — Infrastructure: for a given sample and a list of models, produce token counts and chunk counts (use simple rules or a single tokenizer if multi-provider is heavy). No need for full multi-provider tokenizers in v1. | Unit test: sample text + model context limit → token count and chunk count. | Phase 0 |
| 4.3 | **Simulation pipeline** — Infrastructure: normalize documents from sampleIds → tokenize/chunk/estimate → then call same Domain scoring as analyze, with optional cost/latency estimates. Output: SimulationScore[] + explainability. | Integration test: sampleIds + useCase + priority → ranked SimulationScore[] and explainability. | 0.4, 4.1, 4.2 |
| 4.4 | **Credits** — Infrastructure: credit balance per user; debit on simulation run. Application: before running simulation, check balance; after success, debit. | Unit/integration: run simulation → balance decreases; insufficient balance → 402 or clear error. | 3.1 |
| 4.5 | **Simulation API + use case** — POST /api/simulation/run (useCase, priority, sampleIds); GET /api/simulation/runs, GET /api/simulation/runs/:runId. Application: auth → credit check → run pipeline → debit → persist run metadata (optional) → return results. | API + integration tests. | 4.3, 4.4 |
| 4.6 | **Simulation UI** — Upload UI, “Run simulation” button, results list with “Why this worked for your data,” optional history of runs. | E2E or manual: login → upload → run → see results; run again → credits decrease. | 4.5 |

**Exit criterion:** End-to-end simulation flow with auth, credits, and explainability; no drift yet.

---

### 13.7 Phase 5: Compare + Export

**Goal:** Compare up to 3 models with scenario toggles; export decision summary (e.g. JSON first, then PDF/diagram if needed).

| Step | What to implement | How to test | Depends on |
|------|-------------------|-------------|------------|
| 5.1 | **Compare (Domain + Application)** — Given model ids and scenario (e.g. 2× usage, region change), recompute cost/latency or applicability. Return comparison table. | Unit/integration: fixed models + scenario → comparison rows. | Phase 0, 1.1 |
| 5.2 | **POST /api/compare** — Request: modelIds, scenario. Response: comparison payload. | API test. | 5.1 |
| 5.3 | **Export (Application + Infra)** — Build summary from selection + explainability. Implement JSON export first; add PDF/diagram/IaC as separate steps. Check entitlement (e.g. paid for export). | Unit test: export payload shape; integration: POST /api/export with format=json. | 0.3, 3.1 |
| 5.4 | **Compare UI + Export UI** — Compare view (side-by-side, scenario toggles); Export button → format choice → download or link. | Manual: select models → compare → change scenario → export JSON. | 5.2, 5.3 |

**Exit criterion:** Users can compare selected models and export at least JSON; entitlement enforced for export if required.

---

### 13.8 Phase 6: Drift (Baseline + Detection + Dashboard)

**Goal:** Paid users can register a deployment for tracking; system stores baseline snapshot; drift detection runs (scheduled or on-demand); impact scoring uses preset; dashboard shows events and actions.

| Step | What to implement | How to test | Depends on |
|------|-------------------|-------------|------------|
| 6.1 | **Baseline snapshot** — Infrastructure: when user starts tracking, snapshot current catalog (and pricing, etc.) for that deployment. Store by deploymentId. | Integration: create TrackedDeployment → baseline stored; fetch by id. | 1.1, 0.5 |
| 6.2 | **Drift detection** — Infrastructure: job or endpoint that compares current catalog (and related data) to a baseline; produce list of “what changed” (provider/model/capability). Call Domain impact scoring with preset drift_thresholds → DriftEvent[]. | Integration test: change catalog → run detection → get DriftEvents with severity. | 0.5, 6.1 |
| 6.3 | **Drift API** — POST /api/drift/track, GET /api/drift/deployments, GET /api/drift/deployments/:id/events, POST .../actions. Entitlement: paid only. | API tests; 403 for non-paid. | 6.1, 6.2, 3.1 |
| 6.4 | **Drift dashboard UI** — List tracked deployments; timeline or list of drift events; detail view (before/after, why it matters, recommended actions); trigger actions (notify, suggest, etc.). | Manual: track deployment → change catalog (or mock) → run detection → open dashboard → see events. | 6.3 |

**Exit criterion:** Paid users can track deployments, see drift events with severity and recommendations, and trigger actions.

---

### 13.9 Summary: Dependency Order and Test Strategy

| Phase | Delivers | Test focus |
|-------|----------|------------|
| 0 | Domain types + pure scoring + drift impact | Unit tests only |
| 1 | Stack Analyzer with static catalog + localStorage presets | Unit + integration + one E2E path |
| 2 | Leaderboard + optional backend catalog | Integration + API + UI |
| 3 | Auth + presets API | Integration + API + E2E preset flow |
| 4 | Simulation (upload, pipeline, credits) | Unit (pipeline steps) + integration + E2E |
| 5 | Compare + Export | Unit + API + UI |
| 6 | Drift (baseline, detection, dashboard) | Integration + API + UI |

**Suggested repo layout (conceptual):**

- **Domain:** Single package or folder (e.g. `packages/domain` or `src/domain`) with types and pure functions; no imports from app or infra.
- **Application:** Use-case handlers or services that import domain and infrastructure ports; keep each use case in a small file or class.
- **Infrastructure:** Adapters (catalog, presets, auth, credits, simulation pipeline, drift detection) in separate modules; each implement a port interface used by Application.
- **Presentation:** Pages and components; call API or (Phase 1) direct Application/domain for client-side evaluate.

Start with **Phase 0**, then **Phase 1** as the first vertical slice that delivers user-visible value (Stack Analyzer). Add phases 2–6 in order as needed; 5 and 6 can be parallelized after 4 if the team splits work.

---

## 14. Architecture Diagrams

The following Mermaid diagrams illustrate component architecture, user flows, the backend ingestion system, and system deployment on Google Cloud.

### 14.1 Component Architecture (Layers and Modules)

Shows the four layers and the seven capability modules. Dependencies flow downward; Domain has no dependencies on outer layers.

```mermaid
flowchart TB
    subgraph Presentation["Presentation Layer"]
        WebUI[Web UI / Astro]
        LeaderboardView[Leaderboard View]
        StackAnalyzerUI[Stack Analyzer UI]
        SimulationUI[Simulation UI]
        DriftDashboard[Drift Dashboard]
        CompareExportUI[Compare / Export UI]
    end

    subgraph Application["Application Layer (Use Cases)"]
        LeaderboardUC[Leaderboard]
        AnalyzeUC[Analyze / Rank]
        SimulationUC[Simulation]
        PresetCRUD[Preset CRUD]
        DriftUC[Drift Evaluation]
        CompareUC[Compare & Decide]
        ExportUC[Export]
    end

    subgraph Domain["Domain Layer"]
        ModelSchema[Model Schema]
        Filters[Filters / Policy]
        Scoring[Scoring]
        PresetSchema[Preset Schema]
        DriftModel[Drift Model]
        Explainability[Explainability]
    end

    subgraph Infrastructure["Infrastructure Layer"]
        CatalogStore[Catalog Store]
        PresetStore[Preset Store]
        Auth[Auth]
        Credits[Credits / Billing]
        SimPipeline[Simulation Pipeline]
        Ingestion[Ingestion]
        DriftDetection[Drift Detection]
        Notifications[Notifications]
        ExportGen[Export Generation]
    end

    Presentation --> Application
    Application --> Domain
    Application --> Infrastructure
    Domain --> Infrastructure
```

**Module mapping (horizontal slices):**

| Module | Presentation | Application | Domain | Infrastructure |
|--------|---------------|-------------|--------|-----------------|
| **Catalog & Model Intelligence** | — | Leaderboard, Analyze, Simulation, Drift | Model Schema | Catalog Store, Ingestion |
| **Filtering & Ranking** | Stack Analyzer UI, Leaderboard View | Analyze, Leaderboard, Simulation | Filters, Scoring, Explainability | — |
| **Simulation Engine** | Simulation UI | Simulation UC | Explainability, SimulationScore | Sim Pipeline, Credits |
| **Preset Management** | Stack Analyzer, PresetSelector | Preset CRUD, Apply preset | Preset Schema | Preset Store |
| **Drift Tracking** | Drift Dashboard | Drift UC | Drift Model, Impact scoring | Drift Detection, Notifications |
| **Auth & Entitlements** | — | Gates (simulation, drift, export) | User state / entitlements | Auth, Credits |
| **Export & Reporting** | Compare/Export UI | Export UC | Explainability payloads | Export Gen |

---

### 14.2 User Flow Diagrams (Use Cases)

Each diagram below represents one primary use case from the user’s perspective.

#### 14.2.1 Leaderboard (zero-input or intent-based)

```mermaid
flowchart LR
    A[Landing] --> B[Select Workload Type]
    B --> C[Optional: Select Preset]
    C --> D[Leaderboard View]
    D --> E[Ranked List]
    E --> F[View Details / Why this model?]
    F --> G[Compare or Refine]
```

#### 14.2.2 Stack Analyzer (filter-based analysis)

```mermaid
flowchart LR
    A[Stack Analyzer Page] --> B[Use Preset / Build from Scratch / Load My Preset]
    B --> C[Filter Builder]
    C --> D[Run Analysis]
    D --> E[Results + Filter Sidebar]
    E --> F[Re-run or Why this model?]
    F --> G[Save as Preset]
```

#### 14.2.3 Intent-based ranking (refine then rank)

```mermaid
flowchart LR
    A[Leaderboard] --> B[Refine My Use Case]
    B --> C[Priority: Quality / Cost / Latency / Balanced]
    C --> D[Scale: Prototype / Team / Org / Internet]
    D --> E[Re-ranked Results]
    E --> F[Compare or Export]
```

#### 14.2.4 Simulation (logged-in, sample upload)

```mermaid
flowchart LR
    A[Leaderboard or Refined Results] --> B[Test with My Data]
    B --> C{Logged in?}
    C -->|No| D[Login / Signup]
    D --> E[Upload Samples]
    C -->|Yes| E
    E --> F[Select Use Case + Priority]
    F --> G[Run Simulation]
    G --> H[Ranked Results + Why for your data]
    H --> I[Compare / Export / Save Run]
```

#### 14.2.5 Compare & decide

```mermaid
flowchart LR
    A[Ranked or Simulation Results] --> B[Select up to 3 Models]
    B --> C[Compare View]
    C --> D[Apply Scenario: +2× usage / Region / etc.]
    D --> E[Updated Cost / Latency]
    E --> F[Decision]
    F --> G[Export]
```

#### 14.2.6 Export

```mermaid
flowchart LR
    A[Decision / Comparison] --> B[Export]
    B --> C[Format: PDF / Diagram / JSON / IaC]
    C --> D{Entitlement?}
    D -->|Paid| E[Generate Artifact]
    D -->|No| F[Upgrade prompt]
    E --> G[Download / URL]
```

#### 14.2.7 Drift (paid, opt-in per deployment)

```mermaid
flowchart LR
    A[Preset Applied] --> B[Provider/Model Selected]
    B --> C[Start Tracking]
    C --> D[Baseline Snapshot]
    D --> E[Continuous Monitoring]
    E --> F{Change Detected?}
    F -->|No| E
    F -->|Yes| G[Drift Analysis]
    G --> H[Impact Scoring vs Preset]
    H --> I[Notify / Suggest / Simulate / Lock / Approve]
    I --> J[Drift Dashboard]
```

#### 14.2.8 Preset lifecycle

```mermaid
flowchart LR
    A[Apply Filters] --> B[Review Results]
    B --> C[Save as Preset]
    C --> D[Name + Scope]
    D --> E[Reuse in Leaderboard / Simulation / Drift]
```

---

### 14.3 Backend Ingestion System (Provider & Model Data via Web Scraping)

Data is collected from public sources (docs, pricing, benchmarks, API specs), normalized into the Core Model Schema, and stored in the catalog. Optional: queue for rate limiting and retries.

```mermaid
flowchart TB
    subgraph Sources["External Sources"]
        ProviderDocs[Provider Docs / Changelogs]
        PricingPages[Pricing Pages]
        BenchmarkSites[Benchmark Sites]
        APISpecs[API / SDK Specs]
    end

    subgraph Scrapers["Scrapers / Crawlers"]
        DocScraper[Docs Scraper]
        PricingScraper[Pricing Scraper]
        BenchmarkScraper[Benchmark Scraper]
        APIScraper[API Spec Scraper]
    end

    subgraph Queue["Optional: Queue"]
        TaskQueue[Cloud Tasks / Pub/Sub]
    end

    subgraph Normalize["Normalization"]
        Parser[Parser / Extractor]
        SchemaValidate[Schema Validation]
        Dedupe[Dedupe / Merge by provider+model]
    end

    subgraph Store["Storage"]
        CatalogStoreIng[Catalog Store]
        BaselineStore[Baseline Snapshots for Drift]
    end

    ProviderDocs --> DocScraper
    PricingPages --> PricingScraper
    BenchmarkSites --> BenchmarkScraper
    APISpecs --> APIScraper

    DocScraper --> TaskQueue
    PricingScraper --> TaskQueue
    BenchmarkScraper --> TaskQueue
    APIScraper --> TaskQueue

    TaskQueue --> Parser
    DocScraper --> Parser
    PricingScraper --> Parser
    BenchmarkScraper --> Parser
    APIScraper --> Parser

    Parser --> SchemaValidate
    SchemaValidate --> Dedupe
    Dedupe --> CatalogStoreIng
    Dedupe --> BaselineStore
```

**Data flow summary:**

1. **Scrapers** — Scheduled or event-driven jobs hit provider docs, pricing pages, benchmark sites (e.g. LMSys, HELM), and API/spec URLs. Output: raw structured or semi-structured data (models list, prices, capabilities, limits).
2. **Queue (optional)** — Jobs enqueue parsed tasks to respect rate limits and allow retries (e.g. Cloud Tasks or Pub/Sub on GCP).
3. **Parser / Normalizer** — Maps raw data to ModelDescriptor and related profiles (modality, capabilities, usage_affinity, system_traits, constraints). Enrich with benchmark scores and pricing where available.
4. **Schema validation** — Ensures records conform to Core Model Schema before write.
5. **Dedupe / Merge** — Merge by (provider_id, model_id); prefer latest or highest-confidence source per field.
6. **Catalog Store** — Write/update provider and model records (e.g. MongoDB). Optionally emit baseline snapshots for drift (e.g. on release or schedule).

---

### 14.4 System Architecture (Google Cloud Run + Docker, MongoDB, Storage, LiteLLM, Vector DB)

High-level deployment: web and API run on Cloud Run (Docker); catalog, presets, and app data in MongoDB; object storage for samples and exports; optional LiteLLM for inference; optional Pinecone or ChromaDB for vector search (e.g. semantic catalog or RAG).

```mermaid
flowchart TB
    User[Users / Browser]
    CDN[Cloud CDN optional]

    subgraph GCP["Google Cloud"]
        subgraph CloudRun["Cloud Run"]
            API[API Service]
            IngestionJob[Ingestion Jobs]
            DriftJob[Drift Detection Job]
            SimWorker[Simulation Worker]
        end

        subgraph Data["Data & Storage"]
            MongoDB[(MongoDB)]
            GCS[Cloud Storage]
            Pinecone[Pinecone / ChromaDB]
        end

        subgraph External["External / Optional"]
            LiteLLM[LiteLLM]
        end
    end

    User --> CDN
    CDN --> API
    User --> API

    API --> MongoDB
    API --> GCS
    API --> Pinecone
    API --> LiteLLM

    IngestionJob --> MongoDB
    IngestionJob --> GCS
    DriftJob --> MongoDB
    SimWorker --> MongoDB
    SimWorker --> GCS
    SimWorker --> LiteLLM
    SimWorker --> Pinecone
```

**Component roles:**

| Component | Role |
|-----------|------|
| **Cloud Run (Docker)** | Hosts API service (REST), ingestion worker(s), drift-detection job(s), and optional simulation worker(s). Scale to zero or min instances per service. |
| **MongoDB** | Catalog (providers, models, ModelDescriptor-shaped documents), presets (system + user), users/orgs, baseline snapshots, simulation run metadata, drift events. Can be Atlas or self-hosted on GCE. |
| **Cloud Storage (or S3-compatible)** | Ephemeral sample uploads (simulation input), export artifacts (PDF, JSON, diagram, IaC), optional raw ingestion cache. Lifecycle rules for TTL on samples. |
| **Pinecone / ChromaDB** | Vector store for semantic search over catalog (e.g. “find models like X”), or for RAG over docs when powering guided refinement. Optional. |
| **LiteLLM** | Optional unified proxy to multiple LLM providers; used by simulation pipeline for tokenization or inference when estimating cost/latency per provider/model. |
| **Cloud CDN** | Optional; cache static assets and optionally API responses (e.g. catalog, leaderboard) for anonymous users. |
| **Ingestion jobs** | Run on schedule or trigger; run scrapers, normalize, validate, merge, then write to MongoDB (and optionally refresh baseline snapshots). |
| **Drift detection job** | Compare current catalog (and related data) to baseline snapshots; compute diff, run domain impact scoring, write DriftEvents to MongoDB; optionally trigger notifications. |

**Simplified deployment view:**

```mermaid
flowchart LR
    subgraph Client["Client"]
        Browser[Browser / Svelte]
    end

    subgraph CloudRun["Cloud Run"]
        Docker[API Container]
    end

    subgraph Services["GCP / External Services"]
        MongoDB[(MongoDB)]
        GCS[Cloud Storage]
        Pinecone[Pinecone]
        ChromaDB[ChromaDB]
        LiteLLM[LiteLLM]
    end

    Browser --> Docker
    Docker --> MongoDB
    Docker --> GCS
    Docker --> Pinecone
    Docker --> ChromaDB
    Docker --> LiteLLM
```

---

This architecture keeps WiseStackAI **modular** (clear module boundaries), **layered** (dependency rule and single responsibility per layer), and **aligned** with the v2 requirements for core schema, user flows, simulation, and drift + presets.
