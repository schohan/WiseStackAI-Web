# Phase 3 — MVP Features (Tier 1)

Build the core product features that make WiseStackAI valuable to AI/ML Engineers: model registry, presets, golden datasets, evaluations, three-tier recommendations, decision history, and the application UI.

**Prerequisite:** Phase 2 is complete (organizations, teams, memberships, projects, billing).

---

## Task Dependency Graph

```
3.1  Seed Model Registry
 └─► 3.2  Model Registry API + UI (Browse & Filter)

3.12 App Layout, Dashboard, Navigation (parallel with 3.1–3.2)

3.3  Organization Onboarding UI
3.4  User Management UI

3.5  Preset Module
 └─► 3.6  Multi-Dimensional Analysis
       └─► 3.7  Recommendation Engine

3.8  Golden Dataset Module
 └─► 3.9  Evaluation Module (depends on 3.7 + 3.8)
       └─► 3.10 Share & Export Results

3.11 Decision History (after 3.7 + 3.9)
```

---

## Task 3.1 — Seed Global Model Registry

**Implements:** SYS-4 (Seed Global Model Registry)

**What gets built:**
- Provider and model type definitions at `src/lib/modules/model-registry/model-registry.schema.ts`
- Seed script at `src/lib/db/seeds/005-model-registry.ts`

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/00-platform/use-cases-system.md` (SYS-4 section — includes document structures)
- `docs/03-modules/model-registry/module-context.md`

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/00-platform/use-cases-system.md (SYS-4: Seed Global Model Registry)
- docs/03-modules/model-registry/module-context.md

## Task
Implement SYS-4: Seed Global Model Registry for WiseStackAI.

### What to generate

1. **Schema** at `src/lib/modules/model-registry/model-registry.schema.ts`
   - Interface ProviderDocument:
     { _id, name, slug, apiBaseUrl, authMethod, regions: string[],
       dataProcessingLocations: string[], complianceCertifications: string[],
       termsUrl, status: "active"|"inactive", createdAt, updatedAt }
   - Interface ModelDocument:
     { _id, providerId, identifier, displayName, capabilities: string[],
       contextWindow: number,
       pricing: { input1kTokens: number, output1kTokens: number },
       benchmarks: { mmlu?: number, humanEval?: number, [key: string]: number|undefined },
       deploymentOptions: string[],
       compliance: { hipaa: boolean, gdpr: boolean, soc2: boolean, dataResidency: string[] },
       status: "active"|"deprecated"|"preview",
       dataQuality: "complete"|"partial",
       releasedAt?, deprecatedAt?, createdAt, updatedAt }
   - Collection name constants: "providers", "models"

2. **Seed script** at `src/lib/db/seeds/005-model-registry.ts`
   - Seeds initial providers (at minimum):
     OpenAI, Anthropic, Google (Gemini), Meta (Llama), Mistral, Cohere, AWS Bedrock, Azure OpenAI
   - Seeds representative models for each provider (at minimum 2-3 per provider):
     OpenAI: GPT-4o, GPT-4o-mini, o1
     Anthropic: Claude 3.5 Sonnet, Claude 3.5 Haiku, Claude 3 Opus
     Google: Gemini 2.0 Flash, Gemini 1.5 Pro
     Meta: Llama 3.1 405B, Llama 3.1 70B, Llama 3.1 8B
     Mistral: Mistral Large, Mistral Medium, Mistral Small
     Cohere: Command R+, Command R
     (Include realistic but approximate pricing, context windows, and benchmark scores)
   - Idempotent: checks by slug/identifier before inserting

3. **Update** `src/lib/db/run-seeds.ts` to include 005-model-registry

### Constraints
- Pricing data should be approximate but realistic (use publicly known values)
- Benchmark scores should be approximate (from public leaderboards)
- Compliance data can use reasonable defaults (most providers support SOC2/GDPR)
- Script is idempotent — safe to re-run
- Follow coding-standards.md patterns
```

**Verification:**
- Run seed — 8+ providers and 15+ models exist in DB
- Each model has pricing, capabilities, and benchmark data
- Run again — no duplicates

---

## Task 3.2 — Model Registry API + UI (Browse & Filter)

**Implements:** UC-1.2 (Browse and Filter the Model Registry)

**What gets built:**
- Repository at `src/lib/modules/model-registry/model-registry.repository.ts`
- Service at `src/lib/modules/model-registry/model-registry.service.ts`
- API routes at `src/pages/api/models/` and `src/pages/api/providers/`
- Svelte components for the registry UI
- Registry page at `src/pages/app/registry.astro`

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/use-cases.md` (UC-1.2: Browse and Filter the Model Registry)
- `docs/03-modules/model-registry/module-context.md`
- `src/lib/modules/model-registry/model-registry.schema.ts` (from Task 3.1)
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/01-product/use-cases.md (UC-1.2: Browse and Filter the Model Registry)
- docs/03-modules/model-registry/module-context.md
- src/lib/modules/model-registry/model-registry.schema.ts
- src/lib/middleware/index.ts

## Task
Implement UC-1.2: Browse and Filter the Model Registry — both backend API and frontend UI.

### What to generate

#### Backend

1. **Repository** at `src/lib/modules/model-registry/model-registry.repository.ts`
   - Not tenant-scoped (global data)
   - findModels(filters): paginated, filterable query supporting:
     provider (by providerId or slug), capabilities (array contains),
     minContextWindow, maxPriceInput, maxPriceOutput,
     benchmarkThreshold (e.g., mmlu >= 0.85),
     compliance (hipaa, gdpr, soc2),
     status, sort (by any numeric field), limit, offset
   - findModelById(id): single model with provider info
   - findProviders(): all active providers
   - Superadmin CRUD methods: createModel, updateModel, deprecateModel, createProvider, updateProvider

2. **Service** at `src/lib/modules/model-registry/model-registry.service.ts`
   - browseModels(filters): applies filters, returns models with provider details joined
   - getModelDetail(modelId): returns full model with provider
   - compareModels(modelIds): returns side-by-side comparison data
   - searchModels(query): text search across name, provider, capabilities

3. **API routes**
   - `src/pages/api/models/index.ts`
     GET — browse/filter models (authenticated, requires model.browse)
     Query params: provider, capability, minContext, maxPriceInput, maxPriceOutput,
                   compliance, benchmark, sort, order, limit, offset, search
   - `src/pages/api/models/[modelId].ts`
     GET — model detail (authenticated)
   - `src/pages/api/models/compare.ts`
     GET — compare multiple models (query param: ids=id1,id2,id3)
   - `src/pages/api/providers/index.ts`
     GET — list all providers (authenticated)
   - `src/pages/api/admin/models/index.ts`
     POST — add model (superadmin)
   - `src/pages/api/admin/models/[modelId].ts`
     PUT — update model (superadmin)
     DELETE — deprecate model (superadmin)

#### Frontend

4. **Registry page** at `src/pages/app/registry.astro`
   - Protected page (auth check in frontmatter)
   - Renders the RegistryBrowser component as a Svelte island

5. **RegistryBrowser component** at `src/components/registry/RegistryBrowser.svelte`
   - Full-page registry browser
   - Filter sidebar (provider, capability, price range, context window, compliance, benchmarks)
   - Model card grid/list view with key metrics
   - Sort controls (price, performance, context window)
   - Search bar with text search
   - Click to expand model detail
   - Uses $state for filter state, $derived for filtered results
   - Fetches from /api/models with query params

6. **ModelCard component** at `src/components/registry/ModelCard.svelte`
   - Displays: model name, provider, pricing, context window, top benchmarks, capabilities as badges, compliance badges
   - Click handler to navigate to detail or expand

7. **ModelDetail component** at `src/components/registry/ModelDetail.svelte`
   - Full model profile view
   - All benchmarks, pricing breakdown, deployment options, compliance details
   - Compare button to add to comparison

8. **FilterSidebar component** at `src/components/registry/FilterSidebar.svelte`
   - Provider checkboxes, capability checkboxes
   - Price range slider, context window range
   - Compliance toggles (HIPAA, GDPR, SOC2)
   - Benchmark threshold inputs

### Constraints
- Use Svelte 5 runes only
- Use Tailwind CSS with shared component classes from components.css
- Use fetch() to call API routes
- Responsive layout (mobile-friendly)
- Follow coding-standards.md patterns for both backend and frontend
```

**Verification:**
- Browse registry — models display with correct data
- Apply filters — results narrow correctly
- Sort by price — cheapest first/last
- Search "claude" — shows Anthropic models
- Click model — detail view appears

---

## Task 3.3 — Organization Onboarding UI

**Implements:** UC-1.1 (Onboard Organization and Invite Team)

**What gets built:**
- Onboarding page at `src/pages/app/onboarding.astro`
- OnboardingWizard component at `src/components/onboarding/OnboardingWizard.svelte`

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/use-cases.md` (UC-1.1: Onboard Organization and Invite Team)
- Existing org/team/invite API routes from Phase 2

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/01-product/use-cases.md (UC-1.1: Onboard Organization and Invite Team)

## Task
Implement UC-1.1: Onboard Organization and Invite Team — the frontend onboarding wizard.

### What to generate

1. **Onboarding page** at `src/pages/app/onboarding.astro`
   - Auth-protected page
   - Checks if user already has an org — if so, redirects to dashboard
   - Renders OnboardingWizard as Svelte island

2. **OnboardingWizard** at `src/components/onboarding/OnboardingWizard.svelte`
   - Multi-step wizard with progress indicator:
     Step 1: Organization profile (name, industry dropdown, team size dropdown)
     Step 2: Create initial team (name, description)
     Step 3: Invite team members (email + role, add multiple)
     Step 4: Confirmation and redirect to dashboard
   - Each step calls the appropriate API (org settings, team create, invites)
   - Uses $state for wizard state, $derived for validation and progress
   - Professional, clean design with Tailwind
   - Skip option for steps 2 and 3

### Constraints
- Use Svelte 5 runes only
- Calls existing API endpoints from Phase 2
- Graceful error handling with inline messages
- Follow coding-standards.md patterns
```

---

## Task 3.4 — User Management UI

**Implements:** UC-1.10 (Manage Organization Users and Roles)

**What gets built:**
- Members page at `src/pages/app/[orgSlug]/members.astro`
- MemberList, InviteForm, RoleSelector components

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/use-cases.md` (UC-1.10)
- Phase 2 membership and invite API routes

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/01-product/use-cases.md (UC-1.10: Manage Organization Users and Roles)

## Task
Implement UC-1.10: Manage Organization Users and Roles — the frontend UI.

### What to generate

1. **Members page** at `src/pages/app/members.astro`
   - Auth-protected, resolves current org from session
   - Renders MemberManager as Svelte island

2. **MemberManager** at `src/components/members/MemberManager.svelte`
   - Tab layout: "Members" | "Pending Invites"
   - Members tab: table of all org members (name, email, role, teams, joined date)
   - Actions per member: change role (dropdown), assign to team, remove (with confirmation)
   - Invite tab: list of pending invites with resend/revoke actions
   - "Invite Member" button opens InviteModal

3. **InviteModal** at `src/components/members/InviteModal.svelte`
   - Modal dialog for inviting a user
   - Fields: email, role (dropdown: org_admin, org_member, team_admin, team_member, viewer), team (optional dropdown)
   - Submits to POST /api/orgs/:orgId/invites
   - Shows success or error feedback

4. **RoleSelector** at `src/components/members/RoleSelector.svelte`
   - Dropdown component for selecting a role
   - Groups roles by scope (org-level, team-level)
   - Shows description for each role on hover/focus

### Constraints
- Use Svelte 5 runes only
- Calls existing Phase 2 API endpoints
- Org Admin permission required for management actions
- Non-admin members see read-only view
- Follow coding-standards.md patterns
```

---

## Task 3.5 — Preset Module

**Implements:** UC-1.3 (Create and Manage Presets)

**What gets built:**
- Schema at `src/lib/modules/presets/preset.schema.ts`
- Repository at `src/lib/modules/presets/preset.repository.ts`
- Service at `src/lib/modules/presets/preset.service.ts`
- API routes at `src/pages/api/orgs/[orgId]/presets/`
- Preset UI components and page

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/use-cases.md` (UC-1.3: Create and Manage Presets)
- `docs/03-modules/preset/module-context.md`
- `src/lib/modules/model-registry/model-registry.schema.ts`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/01-product/use-cases.md (UC-1.3: Create and Manage Presets)
- docs/03-modules/preset/module-context.md
- src/lib/modules/model-registry/model-registry.schema.ts
- src/lib/middleware/index.ts

## Task
Implement UC-1.3: Create and Manage Presets — backend and frontend.

### What to generate

#### Backend

1. **Schema** at `src/lib/modules/presets/preset.schema.ts`
   - Interface PresetDocument:
     { _id, organizationId, teamId, projectId?, name, description?,
       requirements: {
         taskType: string (chat, code, embedding, vision, summarization, etc.),
         minPerformance?: { mmlu?: number, humanEval?: number, [key:string]: number|undefined },
         maxLatency?: { p50?: number, p95?: number, p99?: number },
         maxBudget?: { monthlyUsd?: number, perRequestUsd?: number },
         compliance?: { hipaa?: boolean, gdpr?: boolean, soc2?: boolean, dataResidency?: string[] },
         providers?: { preferred?: string[], excluded?: string[] },
         deployment?: { type?: "api"|"on-prem"|"cloud-marketplace", regions?: string[] },
         minContextWindow?: number
       },
       visibility: "team"|"org",
       createdBy, createdAt, updatedAt }

2. **Repository** at `src/lib/modules/presets/preset.repository.ts`
   - Constructor takes Db and orgId
   - findByTeam(teamId): list presets for a team
   - findByOrg(): list org-visible presets
   - findById(id): single preset
   - create(input): insert
   - update(id, input): partial update
   - delete(id): remove

3. **Service** at `src/lib/modules/presets/preset.service.ts`
   - createPreset(input): validates, checks preset limit for tier, creates. Audit log.
   - updatePreset(presetId, input): validates, updates. Audit log.
   - deletePreset(presetId): removes. Audit log.
   - matchPresetToModels(presetId): loads preset requirements, queries model registry with matching filters, ranks results by fit score, returns sorted matches.
   - clonePreset(presetId, newName): duplicates a preset. Audit log.

4. **API routes** at `src/pages/api/orgs/[orgId]/presets/`
   - `index.ts` — GET (list), POST (create)
   - `[presetId].ts` — GET (detail + matched models), PUT (update), DELETE (delete)
   - `[presetId]/match.ts` — GET (run matching algorithm, return ranked models)
   - `[presetId]/clone.ts` — POST (clone preset)

#### Frontend

5. **Presets page** at `src/pages/app/presets.astro`
   - Auth-protected, renders PresetManager as Svelte island

6. **PresetManager** at `src/components/presets/PresetManager.svelte`
   - List view of all presets (team + org-visible)
   - Card layout showing preset name, task type, key requirements, match count
   - "Create Preset" button opens PresetEditor

7. **PresetEditor** at `src/components/presets/PresetEditor.svelte`
   - Full-page or modal form for creating/editing a preset
   - Sections: Basic Info, Task Type, Performance Requirements, Budget, Compliance, Provider Preferences, Deployment
   - Each section has appropriate input types (sliders, toggles, dropdowns, multi-select)
   - Live preview: as requirements change, show count of matching models
   - Save button calls POST or PUT

8. **PresetMatchResults** at `src/components/presets/PresetMatchResults.svelte`
   - After saving, shows ranked model matches
   - Each match shows: model name, fit score, which requirements are met/unmet
   - Partially matching models shown with unmet criteria highlighted

### Constraints
- Use Svelte 5 runes only
- Matching algorithm runs server-side (not in browser)
- Preset limit enforced per billing tier (free: 3, team+: unlimited)
- Follow coding-standards.md patterns for both backend and frontend
```

---

## Task 3.6 — Multi-Dimensional Model Analysis

**Implements:** UC-1.4 (Run Multi-Dimensional Model Analysis)

**What gets built:**
- Analysis service logic (extends model-registry service)
- API route for comparison
- Comparison UI components

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/use-cases.md` (UC-1.4)
- `src/lib/modules/model-registry/model-registry.service.ts`
- `src/lib/modules/presets/preset.schema.ts`

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/01-product/use-cases.md (UC-1.4: Run Multi-Dimensional Model Analysis)
- src/lib/modules/model-registry/model-registry.service.ts
- src/lib/modules/presets/preset.schema.ts

## Task
Implement UC-1.4: Run Multi-Dimensional Model Analysis.

### What to generate

#### Backend

1. **Analysis functions** added to `src/lib/modules/model-registry/model-registry.service.ts` (or a new analysis.service.ts)
   - compareModels(modelIds, presetId?): for each model, computes:
     Performance: normalized scores across all benchmarks
     Cost: pricing comparison at different volume levels (1K, 10K, 100K, 1M tokens/day)
     Compliance: boolean matrix (HIPAA, GDPR, SOC2, data residency) per model
     Latency: P50/P95/P99 estimates (from registry data or provider metadata)
   - Returns a structured comparison object suitable for rendering tables and charts

2. **API route** at `src/pages/api/orgs/[orgId]/analysis/compare.ts`
   - POST — compare models { modelIds: string[], presetId?: string }
   - Returns multi-dimensional comparison data

#### Frontend

3. **Compare page** at `src/pages/app/compare.astro`
   - Auth-protected
   - Renders CompareView as Svelte island

4. **CompareView** at `src/components/analysis/CompareView.svelte`
   - Model selector (pick 2-10 models from registry or from preset matches)
   - Comparison table showing all dimensions side by side
   - Performance bar charts per benchmark
   - Cost comparison at different scales
   - Compliance matrix (checkmarks/crosses)
   - Re-rank by any dimension (click column header to sort)
   - Filter/hide dimensions
   - "Get Recommendations" button (links to Task 3.7)

5. **ComparisonTable** at `src/components/analysis/ComparisonTable.svelte`
   - Reusable table component for side-by-side model comparison
   - Sticky header row with model names
   - Grouped rows by dimension (Performance, Cost, Compliance, Latency)
   - Visual indicators (green/yellow/red) for relative performance

### Constraints
- Use Svelte 5 runes only
- Comparison runs server-side
- Support 2-10 models in a single comparison
- Follow coding-standards.md patterns
```

---

## Task 3.7 — Three-Tier Recommendation Engine

**Implements:** UC-1.5 (Get Three-Tier Recommendations)

**What gets built:**
- Recommendation engine at `src/lib/modules/recommendation-engine/`
- API route for generating recommendations
- Recommendation display UI

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/use-cases.md` (UC-1.5)
- `docs/03-modules/recommendation-engine/module-context.md`
- `src/lib/modules/model-registry/model-registry.schema.ts`
- `src/lib/modules/presets/preset.schema.ts`

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/01-product/use-cases.md (UC-1.5: Get Three-Tier Recommendations)
- docs/03-modules/recommendation-engine/module-context.md
- src/lib/modules/model-registry/model-registry.schema.ts
- src/lib/modules/presets/preset.schema.ts

## Task
Implement UC-1.5: Three-Tier Recommendation Engine.

### What to generate

1. **Schema** at `src/lib/modules/recommendation-engine/recommendation.schema.ts`
   - Interface Recommendation:
     { tier: "performance"|"budget"|"balanced",
       modelId, providerId, modelName, providerName,
       projectedMonthlyCost: number,
       performanceScores: Record<string, number>,
       complianceStatus: Record<string, boolean>,
       latencyEstimates: { p50, p95, p99 },
       rationale: string }
   - Interface RecommendationSet:
     { presetId, presetName, generatedAt, recommendations: Recommendation[],
       selectedTier?, selectedBy?, selectedAt?, overrideReason? }

2. **Engine** at `src/lib/modules/recommendation-engine/recommendation.engine.ts`
   - generateRecommendations(preset, matchedModels): produces exactly 3 recommendations:
     **Performance** — select the model with highest aggregate benchmark scores that meets all hard constraints (compliance, context window)
     **Budget** — select the cheapest model that meets minimum thresholds defined in the preset
     **Balanced** — select the model with the best performance-per-dollar ratio
   - Each recommendation includes a rationale string explaining why it was chosen
   - If only one model qualifies, return it as the single recommendation with explanation
   - If no models qualify, return empty with explanation of which constraints are unsatisfied

3. **Service** at `src/lib/modules/recommendation-engine/recommendation.service.ts`
   - getRecommendations(presetId): loads preset, matches against registry, runs engine, returns recommendation set
   - selectRecommendation(presetId, tier, selectedBy, reason?): records the decision. Audit log.
   - saveRecommendationSet(set): persists to evaluations or a dedicated collection

4. **API route** at `src/pages/api/orgs/[orgId]/presets/[presetId]/recommendations.ts`
   - GET — generate recommendations for this preset (requires preset.read)
   - POST — select a recommendation tier { tier, reason? } (requires evaluation.run)

#### Frontend

5. **RecommendationView** at `src/components/recommendations/RecommendationView.svelte`
   - Three-column layout showing Performance | Budget | Balanced
   - Each column: model name, provider, projected cost, key scores, compliance badges, rationale
   - Visual comparison (cost bar, performance radar or bar chart)
   - "Select" button on each column to choose
   - Option to share all three with a team lead

6. **RecommendationCard** at `src/components/recommendations/RecommendationCard.svelte`
   - Individual recommendation card for a single tier
   - Tier label with color coding (gold=performance, green=budget, blue=balanced)
   - Model info, cost, scores, rationale

### Constraints
- Use Svelte 5 runes only
- Engine is deterministic given the same inputs
- Selection is logged to audit and decision history
- Follow coding-standards.md patterns
```

---

## Task 3.8 — Golden Dataset Module

**Implements:** UC-1.6 (Upload and Manage Golden Datasets)

**What gets built:**
- Schema at `src/lib/modules/golden-datasets/golden-dataset.schema.ts`
- Repository at `src/lib/modules/golden-datasets/golden-dataset.repository.ts`
- Service at `src/lib/modules/golden-datasets/golden-dataset.service.ts`
- API routes at `src/pages/api/orgs/[orgId]/datasets/`
- Dataset management UI components

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/use-cases.md` (UC-1.6)
- `docs/03-modules/golden-dataset/module-context.md`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/01-product/use-cases.md (UC-1.6: Upload and Manage Golden Datasets)
- docs/03-modules/golden-dataset/module-context.md
- src/lib/middleware/index.ts

## Task
Implement UC-1.6: Upload and Manage Golden Datasets.

### What to generate

#### Backend

1. **Schema** at `src/lib/modules/golden-datasets/golden-dataset.schema.ts`
   - Interface GoldenDatasetDocument:
     { _id, organizationId, teamId, projectId?, name, description?,
       version: string,
       samples: Array<{ input: string, expectedOutput: string, evaluationCriteria?: string[] }>,
       metadata: { sampleCount: number, avgInputLength: number, avgOutputLength: number },
       format: "json"|"csv",
       status: "processing"|"ready"|"error",
       storageSizeMb: number,
       createdBy, createdAt, updatedAt }

2. **Repository** at `src/lib/modules/golden-datasets/golden-dataset.repository.ts`
   - Constructor takes Db and orgId
   - findByTeam(teamId): list datasets for a team
   - findByProject(projectId): list datasets for a project
   - findById(id): single dataset
   - create(input): insert
   - addVersion(datasetId, version, samples): create new version of existing dataset
   - delete(id): remove

3. **Service** at `src/lib/modules/golden-datasets/golden-dataset.service.ts`
   - createDataset(input, file): validates format (JSON array or CSV), parses samples, computes metadata, checks storage limit, stores. Audit log.
   - getDataset(datasetId): returns dataset with metadata
   - listDatasets(teamId): returns datasets with version info
   - createVersion(datasetId, file): validates, creates new version preserving old. Audit log.
   - deleteDataset(datasetId): checks no active evaluations reference it. Audit log.

4. **API routes** at `src/pages/api/orgs/[orgId]/datasets/`
   - `index.ts` — GET (list), POST (upload — multipart form data or JSON body)
   - `[datasetId].ts` — GET (detail), DELETE (remove)
   - `[datasetId]/versions.ts` — POST (upload new version)

#### Frontend

5. **Datasets page** at `src/pages/app/datasets.astro`
   - Auth-protected, renders DatasetManager as Svelte island

6. **DatasetManager** at `src/components/datasets/DatasetManager.svelte`
   - List of datasets with name, version, sample count, size, status
   - "Upload Dataset" button opens upload flow

7. **DatasetUploader** at `src/components/datasets/DatasetUploader.svelte`
   - File upload zone (drag & drop or file picker)
   - Accepts .json and .csv files
   - Shows upload progress and validation results
   - Name and description fields
   - Preview of parsed samples (first 5)
   - Confirm and upload

8. **DatasetViewer** at `src/components/datasets/DatasetViewer.svelte`
   - Displays dataset details: metadata, version history, sample preview
   - Paginated sample browser (input, expected output, criteria)
   - Version selector dropdown

### Constraints
- Use Svelte 5 runes only
- Dataset storage limit enforced per billing tier
- Samples stored directly in MongoDB document (for MVP; file storage can come later)
- Large datasets (>1000 samples) should be paginated on retrieval
- Follow coding-standards.md patterns
```

---

## Task 3.9 — Evaluation Module

**Implements:** UC-1.7 (Run Custom Evaluation Against Golden Dataset)

**What gets built:**
- Schema at `src/lib/modules/evaluations/evaluation.schema.ts`
- Repository at `src/lib/modules/evaluations/evaluation.repository.ts`
- Service at `src/lib/modules/evaluations/evaluation.service.ts`
- API routes at `src/pages/api/orgs/[orgId]/evaluations/`
- Evaluation UI components

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/use-cases.md` (UC-1.7)
- `docs/03-modules/evaluation/module-context.md`
- `src/lib/modules/golden-datasets/golden-dataset.schema.ts`
- `src/lib/modules/recommendation-engine/recommendation.schema.ts`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/01-product/use-cases.md (UC-1.7: Run Custom Evaluation Against Golden Dataset)
- docs/03-modules/evaluation/module-context.md
- src/lib/modules/golden-datasets/golden-dataset.schema.ts
- src/lib/modules/recommendation-engine/recommendation.schema.ts
- src/lib/middleware/index.ts

## Task
Implement UC-1.7: Run Custom Evaluation Against Golden Dataset.

Note: For the MVP, evaluation execution will be simulated (mock scores). Real AI provider API integration comes later. The data model and workflow should be production-ready.

### What to generate

#### Backend

1. **Schema** at `src/lib/modules/evaluations/evaluation.schema.ts`
   - Interface EvaluationDocument:
     { _id, organizationId, teamId, projectId,
       name, description?,
       presetId?, datasetId, datasetVersion,
       modelIds: ObjectId[],
       config: { metrics: string[], runsPerSample: number, temperature?: number },
       status: "pending"|"running"|"completed"|"failed"|"cancelled",
       startedAt?, completedAt?,
       summary?: { modelResults: Array<{ modelId, scores: Record<string, number>, rank }> },
       recommendations?: RecommendationSet,
       createdBy, createdAt, updatedAt }
   - Interface EvaluationResultDocument:
     { _id, evaluationId, modelId, sampleIndex, runIndex,
       input, expectedOutput, actualOutput,
       scores: Record<string, number>,
       metadata: { latencyMs, tokenCount, cost },
       createdAt }

2. **Repository** at `src/lib/modules/evaluations/evaluation.repository.ts`
   - Constructor takes Db and orgId
   - findByTeam(teamId): list evaluations
   - findByProject(projectId): list evaluations for a project
   - findById(id): single evaluation
   - create(input): insert with status "pending"
   - updateStatus(id, status): change status
   - saveResults(evaluationId, results): bulk insert result documents
   - saveSummary(evaluationId, summary): update evaluation with summary

3. **Service** at `src/lib/modules/evaluations/evaluation.service.ts`
   - createEvaluation(input): validates models exist, dataset exists, checks evaluation limit, creates evaluation as "pending". Audit log.
   - runEvaluation(evaluationId): (for MVP: generates mock results by scoring each model against each sample with simulated metrics). Updates status to "running" then "completed". Computes summary. Generates recommendations via recommendation engine. Audit log.
   - getEvaluationReport(evaluationId): returns evaluation with all results, summary, and recommendations
   - cancelEvaluation(evaluationId): sets status to "cancelled". Audit log.
   - listEvaluations(teamId, options): paginated list with status and summary

4. **API routes** at `src/pages/api/orgs/[orgId]/evaluations/`
   - `index.ts`
     GET — list evaluations (requires evaluation.read)
     POST — create evaluation (requires evaluation.run)
   - `[evaluationId].ts`
     GET — get evaluation detail + results (requires evaluation.read)
     DELETE — cancel evaluation (requires evaluation.run)
   - `[evaluationId]/run.ts`
     POST — trigger evaluation execution (requires evaluation.run)
   - `[evaluationId]/results.ts`
     GET — get detailed per-sample results (requires evaluation.read)

#### Frontend

5. **Evaluations page** at `src/pages/app/evaluations.astro`
   - Auth-protected, renders EvaluationManager as Svelte island

6. **EvaluationManager** at `src/components/evaluations/EvaluationManager.svelte`
   - List of evaluations with status, model count, dataset name, date
   - Status badges (pending, running, completed, failed)
   - "New Evaluation" button opens EvaluationSetup

7. **EvaluationSetup** at `src/components/evaluations/EvaluationSetup.svelte`
   - Step wizard:
     1. Select models (from preset or manual pick from registry)
     2. Select golden dataset
     3. Configure metrics and parameters
     4. Review and run
   - Shows estimated time and cost

8. **EvaluationReport** at `src/components/evaluations/EvaluationReport.svelte`
   - Full evaluation report view
   - Summary: model rankings, aggregate scores
   - Per-model breakdown: scores per metric, per sample
   - Failure analysis: which samples each model got wrong
   - Embedded RecommendationView (from Task 3.7) showing three-tier recommendations
   - Export buttons (PDF, CSV)

### Constraints
- Use Svelte 5 runes only
- MVP uses mock/simulated evaluation results
- Data model must support real evaluation results when providers are integrated later
- Evaluation limit enforced per billing tier
- Follow coding-standards.md patterns
```

---

## Task 3.10 — Share & Export Evaluation Results

**Implements:** UC-1.8 (Share and Export Evaluation Results)

**What gets built:**
- Share/export functionality added to evaluation service
- Export API routes
- Share UI components

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/use-cases.md` (UC-1.8)
- `src/lib/modules/evaluations/evaluation.service.ts`

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/01-product/use-cases.md (UC-1.8: Share and Export Evaluation Results)
- src/lib/modules/evaluations/evaluation.service.ts

## Task
Implement UC-1.8: Share and Export Evaluation Results.

### What to generate

#### Backend

1. **Export functions** added to evaluation service or a new `export.service.ts`
   - exportAsCSV(evaluationId): generates CSV of results (models as columns, metrics as rows)
   - exportAsJSON(evaluationId): generates JSON export of full report
   - (PDF export deferred — CSV and JSON for MVP)

2. **Share functionality** — add to evaluation schema and service
   - Evaluation gains a `sharedWith` field: Array<{ userId, sharedAt, sharedBy }>
   - shareEvaluation(evaluationId, userIds, sharedBy): grants read access. Audit log.
   - Evaluation detail API returns shared-with list

3. **API routes**
   - `src/pages/api/orgs/[orgId]/evaluations/[evaluationId]/export.ts`
     GET — export evaluation results. Query param: format=csv|json
   - `src/pages/api/orgs/[orgId]/evaluations/[evaluationId]/share.ts`
     POST — share evaluation { userIds: string[] }

#### Frontend

4. **ShareModal** at `src/components/evaluations/ShareModal.svelte`
   - Modal for sharing an evaluation
   - User picker (search org members)
   - Shows already-shared-with list

5. **ExportMenu** at `src/components/evaluations/ExportMenu.svelte`
   - Dropdown menu: Export as CSV, Export as JSON
   - Triggers download

### Constraints
- Use Svelte 5 runes only
- Shared evaluations are visible to recipients in their evaluation list
- Follow coding-standards.md patterns
```

---

## Task 3.11 — Decision History

**Implements:** UC-1.9 (View Decision History)

**What gets built:**
- Decision history service and API
- Decision history UI

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/use-cases.md` (UC-1.9)
- `src/lib/modules/evaluations/evaluation.schema.ts`
- `src/lib/modules/recommendation-engine/recommendation.schema.ts`
- `src/lib/modules/audit/audit.schema.ts`

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/01-product/use-cases.md (UC-1.9: View Decision History)
- src/lib/modules/evaluations/evaluation.schema.ts
- src/lib/modules/recommendation-engine/recommendation.schema.ts
- src/lib/modules/audit/audit.schema.ts

## Task
Implement UC-1.9: View Decision History.

### What to generate

#### Backend

1. **Decision history service** at `src/lib/modules/evaluations/decision-history.service.ts`
   - getDecisionHistory(orgId, options): queries evaluations that have a selectedTier in their recommendations, sorted by date. Returns: preset name, dataset name, selected model, tier chosen, who selected, when, evaluation summary.
   - getDecisionDetail(evaluationId): returns the full evaluation with all three recommendations and the selection rationale.
   - searchDecisions(orgId, query): search by model name, preset name, date range, team member.

2. **API route** at `src/pages/api/orgs/[orgId]/decisions/index.ts`
   - GET — list decisions with filters (date range, team, model, search). Requires evaluation.read.
   - `src/pages/api/orgs/[orgId]/decisions/[evaluationId].ts`
   - GET — decision detail. Requires evaluation.read.

#### Frontend

3. **Decisions page** at `src/pages/app/decisions.astro`
   - Auth-protected, renders DecisionHistory as Svelte island

4. **DecisionHistory** at `src/components/decisions/DecisionHistory.svelte`
   - Chronological log of all decisions
   - Each entry: date, preset used, model selected, tier chosen, who decided
   - Filters: date range, team, model, search text
   - Click to expand into full evaluation report

5. **DecisionDetailView** at `src/components/decisions/DecisionDetailView.svelte`
   - Full decision context: all three recommendations, which was chosen and why
   - Links to the evaluation report, preset, and dataset used
   - Timeline of events (evaluation run, recommendation generated, selection made)

### Constraints
- Use Svelte 5 runes only
- Decisions are read-only historical records — no editing
- Follow coding-standards.md patterns
```

---

## Task 3.12 — App Layout, Dashboard, and Navigation

**Implements:** Application shell and navigation

**What gets built:**
- App layout at `src/layouts/AppLayout.astro`
- Dashboard page at `src/pages/app/dashboard.astro`
- Navigation components (sidebar, top nav)
- Login/Register pages

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `src/layouts/Layout.astro` (existing base layout)
- `src/styles/components.css` (shared CSS classes from Phase 1)

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- src/layouts/Layout.astro
- src/styles/components.css

## Task
Build the application shell: layout, navigation, dashboard, and auth pages.

### What to generate

1. **App layout** at `src/layouts/AppLayout.astro`
   - Extends the base Layout.astro
   - Auth check in frontmatter — redirects to /login if not authenticated
   - Sidebar navigation + top bar + main content area
   - Passes session data to Svelte components

2. **Sidebar navigation** at `src/components/app/AppSidebar.svelte`
   - Navigation items:
     Dashboard, Model Registry, Presets, Datasets, Evaluations, Decisions, Members, Settings
   - Active state highlighting based on current path
   - Org switcher (if user has multiple orgs)
   - Collapse/expand toggle for narrow screens
   - User avatar and name at bottom with logout

3. **Top navigation** at `src/components/app/AppTopBar.svelte`
   - Page title (from current route)
   - Search (global search — optional for MVP)
   - Notification bell (placeholder)
   - User menu dropdown (profile, settings, logout)

4. **Dashboard page** at `src/pages/app/dashboard.astro`
   - Uses AppLayout
   - Shows summary cards: recent evaluations, active presets, team activity, quick actions
   - Renders DashboardView as Svelte island

5. **DashboardView** at `src/components/app/DashboardView.svelte`
   - Welcome message with user name
   - Quick stats: total evaluations, active presets, team members, recent decisions
   - Recent activity feed (from audit logs)
   - Quick action buttons: "New Preset", "Upload Dataset", "Run Evaluation"
   - Getting started checklist for new users (has preset? has dataset? has run eval?)

6. **Login page** at `src/pages/login.astro`
   - Clean, centered login form
   - Email/password fields
   - Social login buttons (Google, GitHub, X)
   - "Don't have an account? Sign up" link
   - Uses Better Auth client for form submission

7. **Register page** at `src/pages/register.astro`
   - Registration form: name, email, password
   - Social signup buttons
   - "Already have an account? Log in" link

8. **LoginForm** at `src/components/auth/LoginForm.svelte`
   - Svelte 5 component with form handling
   - Calls authClient.signIn.email() on submit
   - Error display
   - Redirects to /app/dashboard on success

9. **RegisterForm** at `src/components/auth/RegisterForm.svelte`
   - Svelte 5 component with form handling
   - Calls authClient.signUp.email() on submit
   - Redirects to /app/onboarding on success

### Design
- Professional SaaS look using shared component classes
- Dark/light mode support
- Responsive (sidebar collapses on mobile)
- Color scheme: brand-500 for primary actions, clean whites/grays for backgrounds

### Constraints
- Use Svelte 5 runes only
- All styles via Tailwind utilities and shared component classes (no Svelte <style> blocks for shared patterns)
- Auth uses Better Auth client library
- Follow coding-standards.md patterns
```

**Verification:**
- Navigate to /app/dashboard while logged in — full layout renders
- Navigate while logged out — redirected to /login
- Login form works — session created, redirected to dashboard
- Sidebar navigation links work — each page loads
- Dashboard shows real data from API calls
