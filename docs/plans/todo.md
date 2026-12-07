# Dataset task types: rubric scoring, research, custom, images as input (plan, 2026-12-07)

Status: implemented 2026-12-07, not committed. Criteria drafting is a `draft_criteria` synthesis-job mode (agreed 2026-12-07).

## Why

The "What are you testing?" picker has 7 fixed options. Research agents and most image work have no honest home, there is no fallback, and the per-case `rubric` field is stored but never scored. Braintrust/LangSmith use schemaless datasets plus LLM-judge scorers; deep-research benchmarks (DeepResearch Bench RACE, ResearchRubrics) score reports against pass/fail criteria. Keep metric names out of the user's way: they say what a good answer does, results read as decisions.

## Steps

### 1. `rubric_score` metric ("Criteria met")
- [x] Execution plane `judge_metrics.py`: new judge metric. One judge call per case with question, answer and criteria; verdict per criterion `{met, reason}`; score = met / total. Not scored when there are no criteria or no answer.
- [x] Criteria = dataset-level `criteria` + the case's own `rubric` (one criterion per line). Parse `rubric` onto `NormalizedRecord`.
- [x] Runtime reads `payload.dataset.criteria` (same path as `field_schema`); control plane sends it from `build-submit-payload.ts`; `contracts/eval-run-request.schema.json` updated.
- [x] Control plane `BENCHMARK_METRIC_DEFINITIONS` entry (llm_judge, counts toward rank). Run stops before charging when `rubric_score` is asked for and no case has criteria.
- [x] Tests: judge metric (met/unmet/not scored, dataset + case criteria merge), payload, run guard.

### 2. Research task type
- [x] `research`: "Research or long report". Suggested metrics: `rubric_score`, plus `factual_correctness` when cases have reference answers.

### 3. Custom task type + "describe what good looks like"
- [x] `custom`: "Something else". Suggested metric: `rubric_score`.
- [x] Dataset field `criteria: string[]` (max 25, each max 300 chars), editable in intake and dataset settings for research/custom.
- [x] Draft criteria from a plain-words description: new `draft_criteria` synthesis-job mode (platform synthesis model, credits, polling), result is an editable list.

### 4. Images become an input, not a task
- [x] Rename `image_qa` to `question_answering` ("Answer questions": checked against a reference answer; the question can be about an image, a PDF page or text). Rename everywhere: Quick Compare save-as-case, scenario catalog, sample catalog, tests. No aliases (no users yet).
- [x] "Cases include images or PDF pages" checkbox under the picker, stored as `hasImages`. Case review shows the image view for any type when a case has files. (Dropped: scenario fit by `hasImages`. The image scenario still matches `question_answering` datasets; matching every image dataset would list unrelated ones.)
- [x] Vision-model filtering already reads case files (`casesNeedImages`), no change.

### 5. Verify
- [x] Control-plane and execution-plane tests, typecheck.
- [ ] In the app: run a benchmark on a research dataset and see Criteria met scores (not done: the test org has 0 credits).

## Review
- Execution plane: `rubric_score` in `judge_metrics.py` (one judge call per case, verdict per criterion, score = met/total, not scored without criteria or answer). Criteria = dataset `criteria` (payload) + case `rubric` lines (`criteria_list`). Ranks first in `model_ranking.py` and `model-ranking.ts`. `BenchmarkEngine.JUDGE_METRICS` now reuses `JUDGE_METRIC_IDS`.
- Drafting: `draft_criteria` synthesis mode on both planes and in the TS mock plane; description is PII-scanned like pasted contexts; costs no credits (credits are charged on commit, and drafts are never committed); hidden from the project's generation-job list.
- Control plane: task types `question_answering` (was `image_qa`, renamed everywhere, no alias), `research`, `custom`; dataset `criteria` and `hasImages`; `datasetScoringForRun` replaces `fieldSchemaForRun` and blocks a `rubric_score` run before credits when a case has nothing to be judged against; case review shows the image view for any type whose case sends an image; benchmark wizard requires image-reading models when the dataset is flagged.
- Checks: vitest 1336 passed, pytest 200 passed, astro check 0 errors, contracts checksum regenerated (it was already stale for quick-compare-run-request since 8f25ab1).
- In the app (local test user, mock plane): picker shows the new types and the images checkbox; Draft criteria filled 5 editable criteria; the saved dataset kept type `research` and its criteria; suggested metrics were `rubric_score`, `factual_correctness`.
- Follow-up done: results case details show a "Meets N of M criteria" checklist with each verdict and reason (`criteria-checklist.ts`), above the raw evidence. Unit-tested; not yet seen on a real run, since the mock plane emits no judge evidence.
- Not done: no uploader that attaches images to cases of non-extraction datasets (images arrive via Quick Compare, templates or JSON file ids).

---

# Projects, scenarios per evaluation, and layered approvals (recommendation, 2026-12-02)

Status: recommendation agreed, not started. Build in the phase order below.

## Why

- Enterprise users read "workspace" as a tenant or environment (Slack, Databricks, Microsoft Fabric, LangSmith). The near-universal name for "the thing we are building" is **project** (Braintrust, Langfuse, W&B, OpenAI, Foundry).
- A project holds several evaluations for different tasks. Bedrock picks one task type per evaluation job, and Foundry ranks models per scenario. The scenario belongs on the benchmark and the Quick Compare, not on the container.
- Commit `2256ee4` stored `scenarioId` on the workspace. This plan moves it to each benchmark and Quick Compare. It supersedes `workspace-project-evaluations-plan.md`.
- There are no users yet, so rename and reshape code, data and routes directly. No migration, aliases or compatibility shims.

## Target model

```
Organization
├─ Model access setting: creator + hosting provider lists (org admin) → top-level model filter everywhere
└─ Project
   ├─ Compliance requirements (HIPAA, GDPR, SOC2)
   ├─ Datasets            (shared inside this project only)
   ├─ Prompts             (shared inside this project only)
   ├─ Benchmarks          → scenario, latency/budget limits, prompt version, approval, optional drift watch
   └─ Quick Compares      → scenario (or General), prompt version
```

## Recommendations

### 1. Rename Workspace to Project, in code and UI
- [ ] A `projects` collection and module already exist (`lib/modules/project`, team-scoped, with `projectId` already on benchmarks, Quick Compares, datasets, synthesis and spend lines). Make that the one Project: move the workspace fields (visibility, owner, creator) onto it and stop creating workspaces in `presets` (`presetKind: "workspace"`). Keep `presets` for requirements profiles only.
- [ ] Replace `presetId`/`workspaceId` with the existing `projectId` in schemas, services, APIs and UI types (`ScenarioWorkspace` → `Project`). Where a record has both today, keep `projectId` and drop the other.
- [ ] Rename routes `/app/workspaces/...` → `/app/projects/...` and all UI copy.
- [ ] Creating a project asks only for name, description, team and visibility. No scenario.
- [ ] Remove `scenarioId`, `pinnedPrompt`, `shortlistedModelIds`, `validatedSelection`, `driftWatch` and the approval fields from the project.

### 2. Scenario on each benchmark and each Quick Compare
- [ ] Benchmark wizard: scenario is the required first step (`ScenarioCardGrid`). It drives suggested metrics, dataset fit (`splitDatasetsByFit`) and the model filter.
- [ ] Quick Compare: add `scenarioId` to the schema. Show a light chip row with a "General" option (no task filter). Pre-select the scenario last used in this project.
- [ ] Show the scenario on benchmark and Quick Compare cards, results and decision briefs.
- [ ] Project overview groups benchmarks and Quick Compares by scenario, with each scenario's approved model.

### 3. Model filtering: three layers, one list
- [x] Layer 1, org: only models that pass the org's creator and hosting provider lists (rec. 5). Always applied. The list says when the org filter hides models.
- [ ] Layer 2, project: models that meet the project's compliance requirements (`evaluateModelCompliance`).
- [ ] Layer 3, scenario: the scenario's `discovery` category/task plus required capabilities (`modelMatchesScenario`). Default on, with "N fit · M hidden (Show all)". Do not hard-hide: capability tags from the catalog are incomplete.
- [ ] One shared filter function used by the benchmark model picker, the Quick Compare model picker and collections, so the three cannot drift apart.

### 4. Datasets and prompts are shared inside one project
- [ ] Datasets: replace scopes `org | team | benchmark` with ownership by one project (`projectId` required). Any benchmark in the project can use them. No cross-project use.
- [ ] Prompts: replace visibility `private | team | org` with ownership by one project. Project members can see and use them.
- [ ] Benchmarks and Quick Compares pick a prompt and version from the project's prompts (replaces the project-wide `pinnedPrompt`). The run records the exact version used.
- [ ] Copying a dataset or prompt to another project is out of scope for now.

### 5. Approvals at two levels
- [x] **Org level: model creators and hosting providers.** An org admin sets two independent lists. Each list is either allow-only or deny. An empty list means no restriction.
  - **Creators** (who made the model): for example "deny DeepSeek". Matches `model.providerId` (the registry provider document, which is the creator for OpenRouter-canonical rows).
  - **Hosting providers** (who serves the model): for example "allow only Amazon Bedrock". Matches `model.openRouter.endpoints[].providerName`. A model passes when at least one of its endpoints is allowed.
  - A model must pass both lists. The picker says which list hid a model ("Hidden by org policy: creator" / "hosting provider").
  - Models with no endpoint data (`endpointsFetchedAt` empty) are unknown for the hosting list. Hide them while a hosting list is set, and show the count.
  - **Decided: both lists are a dedicated org setting**, not part of compliance policies. Store them on the organization as `settings.modelAccess: { creators: { mode: "allow" | "deny", ids }, hosts: { mode: "allow" | "deny", names } }`, edited by org admins on a Model access settings page.
  - Remove `allowedProviders`/`deniedProviders` from `compliancePolicies`, the policy evaluator, its tests, the Governance dashboard and the report service. Compliance policies keep frameworks and regions only.
  - Admin UI lists creators from the registry and hosting providers from the distinct endpoint names. Changes are written to the audit log.
  - **Runs must respect the hosting list.** OpenRouter is the internal runner and cost source, and it can route a model to any endpoint. When a hosting list is set, send OpenRouter provider routing for each benchmark and Quick Compare call: only the allowed endpoints, with fallbacks off. Otherwise the run can be served by a host the org did not approve.
  - **Cost follows the host.** Estimates and charges use the allowed endpoint's pricing (`endpoints[].pricing`), not the model's default price. Record the host that served each response.
  - Enforce both lists on the server for benchmark runs and Quick Compares, not only in the picker.
  - OpenRouter is not a hosting provider admins choose. It is the internal runner and never appears in these lists.
- [x] **Project level: approved model per scenario.** An approval means "model X for scenario Y in this project". It comes from a benchmark result (or a Quick Compare with a written reason, as today). A newer approval for the same scenario replaces the previous one, and the history is kept.
- [x] Keep the current propose → approve / reject / request changes workflow and comments, re-keyed from workspace to project + scenario.

### 6. Drift watch is an optional step after a benchmark
- [x] After a benchmark has a selected model, offer "Watch this model for drift" on the result. It is stored on the benchmark.
- [x] Any user who can run benchmarks in the project can turn it on or off. Approval permissions for drift watch come later.
- [x] Drift alerts link back to the benchmark and its scenario.

### 7. Requirements
- [ ] Compliance requirements (HIPAA, GDPR, SOC2) live on the project and feed filter layer 2.
- [ ] Latency and budget limits live on each benchmark. The scenario can suggest defaults.

## Phase 1 build steps: project container, rename, project-scoped datasets and prompts

### Facts checked (2026-12-02)
- Workspaces are `presets` docs with `presetKind: "workspace"` (`lib/modules/presets`, 1,443 lines incl. owner transfer and delete rules). API: `/api/orgs/:orgId/presets/:presetId/*` (9 routes). Pages: `/app/workspaces/*` (16 pages).
- A team-scoped `projects` collection exists (`lib/modules/project`: name, slug, `teamId` required, status, per-team limit). It has only a team API (`/teams/:teamId/projects`) and no UI. `projectId` is already on benchmarks, Quick Compares, datasets, synthesis jobs, presets and spend lines, but nothing in the UI sets it.
- Size: `presetId` in 119 files, `workspaceId` in 139, the word "workspace" in 293. Billing attribution has `workspaceId`; the plan limit is "workspaces per org"; RBAC uses `preset.create/read/update/delete` for workspaces.
- Datasets: scope `org | team | benchmark`, plus `presetId`. Prompts: visibility `private | team | org`, plus `presetId`. Org-level pages: `/app/datasets`, `/app/prompts`.

### Approach
- Fields that later phases re-home stay on the project during phase 1 so the app keeps working between phases: `scenarioId` and `pinnedPrompt` move in phase 2, approvals and `driftWatch` in phase 4.
- Split into three commits, each with tests and the Astro check passing.

### 1a. Project container and id (done 2026-12-02)
- [x] Removed the unused team-project module (`lib/modules/project`, `/teams/:teamId/projects` API) and its `projectId` dimension on benchmarks, Quick Compares, datasets, synthesis jobs, quick prompts and spend lines.
- [x] Renamed the workspace code to project: `lib/modules/presets` → `lib/modules/projects`, collection `presets` → `projects`, `presetId`/`workspaceId` → `projectId`, `Preset*`/`Workspace*` types → `Project*`, `ScenarioWorkspace` → `Project`. Provider-source presets and OpenRouter `@preset` keep their names.
- [x] Removed `presetKind`/`requirements_profile`: every `projects` document is a project (default visibility team, owner = creator).
- [x] API: `/api/orgs/:orgId/projects` and `/projects/:projectId/*` (examples run moved under it).
- [x] RBAC: `preset.*` merged into `project.*` (50 permissions); audit actions deduplicated; permission inventory regenerated.
- [x] Plan limits: `maxWorkspaces` → `maxProjects`; per-team project limit removed.
- [x] Dev reset: `pnpm db:reset-projects -- --confirm` deletes projects, the legacy `presets` collection and everything that belongs to a project. Not run yet.
- Scenario, pinned prompt, approvals and drift watch still live on the project and benchmark as before (phases 2 and 4).

### 1b. Routes and copy (done 2026-12-02)
- [x] `/app/workspaces/*` → `/app/projects/*`; legacy `/app/find/*` redirects to `/app/projects`.
- [x] Components, helpers and files renamed (`Workspace*.svelte` → `Project*.svelte`, `lib/find/workspace-*` → `project-*`, `workspace-api.ts` → `project-api.ts`).
- [x] User-facing copy says Project. Docs under `docs/` not yet updated.
- Checks after 1a + 1b: type-check clean, Astro check 0 errors, 1,283 tests pass. Not yet checked in the browser.

### 1c. Datasets and prompts belong to one project (done 2026-12-02)
- [x] Datasets: `projectId` required; remove scopes `org | team | benchmark`. Names unique per project. Sample datasets are copied into the project that imports them.
- [x] Prompts: `projectId` required; remove visibility `private | team | org`. Names unique per project.
- [x] Access: project members (by project visibility) can read and use them. A second project cannot read them; the API returns 404.
- [x] Project nav gets Datasets and Prompts tabs. Remove org-level `/app/datasets` and `/app/prompts` and their nav links.
- [x] Dev database reset with `pnpm db:reset-projects -- --confirm`, then `pnpm db:seed`.

#### Review
- Datasets, synthesis jobs and prompts follow their project's access through `findAccessibleProject`; a hidden one returns 404 (`dataset-access.ts`, `PromptTemplateService`). A run rejects a prompt from another project, and a benchmark rejects another project's dataset (`DatasetNotInProjectError`).
- Prompt pages moved to `/app/projects/:id/prompts/new` and `/app/projects/:id/prompts/:promptId`; datasets live at `/app/projects/:id/datasets`. The stage bar has a Datasets tab.
- Checks: type-check clean, 1,279 tests pass (new `dataset-project-scope.test.ts`, rewritten `prompt.service.test.ts`), production build passes.
- Browser (org2-admin1): sidebar has no Datasets or Prompts; a template dataset imports into a project; a new prompt saves, lists and pins on the Prompt stage, with no console errors.

### Decisions (confirmed 2026-12-02)
1. Existing local data: **reset the dev database**. No migration. Drop workspace presets and their child records, then re-seed.
2. Org-level Datasets and Prompts pages: **remove them** and their nav links. Datasets and prompts are reached only from inside a project.

## Phase 2 build steps: scenario per benchmark and Quick Compare, three-layer filter

### Facts checked (2026-12-02)
- Only `scenarioId` and `pinnedPrompt` sit on the project. `shortlistedModelIds`, `approvedModel`, `recommendation` and `driftWatch` are already on the benchmark.
- Benchmarks already store `scenarioId`, but the wizard has no scenario step. `benchmark.service.ts:225` copies the project's scenario, and the wizard shows it as a read-only banner. `ScenarioCardGrid` is used only by `ProjectCreateForm`.
- Quick Compare has no `scenarioId`. Its `categoryId` comes from the capability chips (`deriveQuickCompareCategory`) and defaults to `text-generation`.
- The benchmark and Quick Compare pickers both use `BenchmarkModelShortlistEditor`, which filters on the client by discovery, capabilities and range. `fetchActiveInferenceModelsForSelection` drops `compliance`, so neither picker applies project compliance. The registry has a second server-side copy of the same filters (`inference-registry.service.ts:900`). `modelMatchesScenario` exists, but no picker calls it.
- Project requirements (`maxLatency`, `maxBudget`, `compliance`) have no edit UI. `benchmark.requirements` is set only when the API body sends it.
- Cards, results and the Summary rail show the raw scenario id. Decision briefs and the project overview show no scenario.

### Decisions (confirmed 2026-12-03)
1. The project-wide pinned prompt **stays** in phase 2. Per-run prompt choice comes later.
2. Project settings **get a Compliance section**; layer 2 filters on it and the server enforces it.
3. Latency and budget limits **move to the benchmark** (run step), and come off the project.

### 2a. Scenario moves to the benchmark and Quick Compare
- [x] Remove `scenarioId` from the project: schema, repository, service, POST/PATCH API, client types, `ProjectCreateForm` (scenario grid) and `ProjectSettingsPage` (dropdown). Remove the copy at `benchmark.service.ts:225`.
- [x] Benchmark wizard: a new first step, **Scenario** (`ScenarioCardGrid`, required). The draft is created on that step with `scenarioId`. Scenario drives suggested metrics (`preselectMetrics`), dataset fit (`splitDatasetsByFit`) and the model filter (layer 3). The read-only banner goes; the step can be changed while the benchmark is a draft.
- [x] Quick Compare: add `scenarioId: string | null` (null = General) to the schema, service and API, validated against the catalog. The wizard gets a chip row of scenarios with General first, pre-selecting the last scenario used in this project. The scenario seeds the picker's task filter (`initialDiscovery`). `categoryId` still comes from the capability chips: scenario discovery categories and scoring categories are different id sets.
- [x] `scenarioLabel(id)` helper: cards (`project-benchmark-summary.ts`, `BenchmarkManager`), results dashboard, Summary rail, Quick Compare list and results, admin run detail and decision brief show the scenario title, not the id.
- [x] Project overview (`ProjectAllItemsPage`) and hub detail (`ProjectDetailPanel`) group benchmarks and Quick Compares by scenario, with the latest `approvedModel` per scenario. Items with no scenario go under General.

### 2b. Three-layer model filter
- [x] New pure module `lib/find/model-filter.ts`: `filterModels(models, { orgAllows?, compliance?, scenarioTasks?, showAllScenario? })` returns `{ allowed, visible, hiddenByOrg, hiddenByProject, outsideScenario }`. `complianceGaps` gives the reason in words; the pickers and the server error use it.
  - Layer 1 (org): a pass-through slot until phase 3 adds `settings.modelAccess`.
  - Layer 2 (project): project `requirements.compliance` checked against each model's `compliance` (the logic `matchProjectToModels` uses, extracted so the server and client share it).
  - Layer 3 (scenario): `modelMatchesScenario` (discovery category/task and required capabilities). Soft: "N fit · M hidden (Show all)".
- [x] `fetchActiveInferenceModelsForSelection` keeps `compliance`. The benchmark and Quick Compare pickers call `filterModels` before their own chip and range filters, and show the hidden counts per layer.
- [x] Collections' benchmark dialog has no picker of its own: it opens the benchmark wizard, which applies the filter. The registry's server filter now calls the same `complianceGaps`, so no separate agreement test is needed.
- [x] Server: Quick Compare create and benchmark run reject models that fail layer 2 (layer 1 joins in phase 3). Layer 3 is never enforced on the server.

### 2c. Requirements
- [x] Project settings get a Compliance section (HIPAA, GDPR, SOC 2, data residency) that writes `project.requirements.compliance`. It feeds layer 2.
- [x] Benchmark wizard run step: optional limits stored on `benchmark.requirements`: max average latency (ms) and max cost per request (USD), both checked against what the run measured (`withinBenchmarkLimits`). A monthly budget, if set through the API, still uses the workload projection. Changed from the plan: average, not p95, because runs record average latency; no pre-fill, because scenarios have no sensitivity data.
- [x] Remove `maxLatency`/`maxBudget` from project requirements.

### Verify
- Unit tests for `filterModels`: each layer alone, all three together, and Show all.
- Service tests: a benchmark draft needs a scenario; Quick Compare stores `scenarioId` and null for General; a model that fails project compliance is rejected on the server.
- Browser: create two benchmarks with different scenarios in one project and see the model list change; run a Quick Compare with General and with a scenario; overview groups by scenario.

### Review (2026-12-03)
- The project has no scenario. Each benchmark picks one on the wizard's first step (changeable while a draft; the server refuses a change after that with 409), and each Quick Compare picks one from chips (General, recent scenarios, "Other scenario…"). Titles replace raw ids on cards, results, the rail, admin run detail and decision briefs. The overview and hub group work by scenario with the approved model for each.
- `filterModels` drives both pickers: compliance hides models outright with a count; the scenario narrows the list with "Show all". Quick Compare create and rerun and benchmark runs refuse models that miss project compliance, before any run record or credits.
- Project settings have a Compliance section. Latency and budget limits are on the benchmark run step; `maxLatency`/`maxBudget` are gone from project requirements, along with the client `project-requirements.ts`.
- Checks: `tsc` clean; Svelte compile clean (only the known `_tenant-detail-template` failure); 205 test files and 1,292 tests pass; production build passes.
- Browser (dev server on port 4323, because another project holds 4321): the scenario step gates the wizard and seeds the Chat filter ("221 more are hidden. Show all"); a missing space in that note was fixed. Limits save, refuse bad values (400 and a wizard message), clear, and reload into the run step. HIPAA on the project hid 564 models in Quick Compare (no dev model lists HIPAA), and submitting a benchmark with two Grok models was refused with a named message while credits stayed at 144. HIPAA was then turned off again. The overview showed the draft under "Chat Assistant · No approved model yet". The test draft benchmark is still in the dev database.
- Not covered: a full benchmark run with limits set (it would spend credits; `withinBenchmarkLimits` has unit tests). Quick Compare `categoryId` still comes from the capability chips, not the scenario. Decisions made without a benchmark do not appear in the overview's approved models.

## Phase 3 build steps: org model access (creators and hosting providers)

### Facts checked (2026-12-03)
- Org settings: `PUT /api/orgs/:orgId` (`org.manage`) takes any `settings` and `featureFlags` without validation. The PII policy (`settings.governance.pii`, its own route and audit action) is the pattern to follow.
- Compliance policies already have `allowedProviders`/`deniedProviders`. They match the catalog provider `slug`/`name`, which is the **creator**, not the host. They are enterprise-only (`enableCompliancePolicies`) and enforced on runs: benchmarks throw (`validateModelsExist` → `assertModelsAllowed`), Quick Compare silently drops failing models, Quick Prompt throws, drift filters alternatives.
- Registry rows carry no creator id and no endpoint list. The creator is the `inferenceId` prefix (`providerPrefixFromInferenceId`). Endpoints (`openRouter.endpoints[].providerName`, per-token `pricing`) live on `stagedModels`, are refreshed by the registry refresh worker, and reach rows only as `hostingProviderCount` and price ranges. `resolveRegistryEnrichment` already maps them to `hostingEndpoints{providerName, providerSlug, ...}` for the detail view.
- `browseInferenceRegistry` already returns `creators[{slug, name}]`. No API lists distinct hosts.
- OpenRouter requests are built only in the execution plane (`openrouter_chat.py`), with no `provider` routing field. Contracts are strict (`EvalSubmitPayload` forbids extra fields).
- Quick Compare and Quick Prompt record the serving host (`providerCostRecords.servingProvider`). **Benchmarks record none**: `benchmark_runtime.py` never sets `provider`/`provider_cost_usd`, so their real cost and host are lost.
- **Credits are flat** (1 per model per case, 1 per Quick Compare model). Model prices only feed spend attribution, the recommendation cost projection and the execution plane's fallback cost estimate.
- Runs start from many places: benchmark create/update/run routes, Quick Compare create/rerun, Quick Prompt, drift re-benchmark and alternatives, MCP/A2A tools, examples, admin ops. Most go through `validateModelsExist` (benchmarks) or `resolveSnapshotModels` (Quick Compare). The judge model is checked by nothing.

### Decisions (confirmed 2026-12-03)
1. Existing compliance-policy provider lists **move into** `modelAccess.creators` by migration, then come off policies.
2. **Credits stay flat.** The allowed host's price drives shown prices, cost projections and recommendations only.
3. **Execution plane changes are in phase 3:** OpenRouter `provider.only` with fallbacks off, and benchmarks record the serving host and real cost.
4. The Model Registry browse page **shows and marks** models outside the org's lists; every run picker hides them.

### 3a. The setting
- [x] `settings.modelAccess: { creators: { mode: "allow" | "deny", ids: string[] }, hosts: { mode, ids: string[] } }` on the organization. Empty ids = no restriction. Ids are slugs (creator slug from the `inferenceId` prefix; host slug from `providerSlug` of the endpoint, normalized).
- [x] Dedicated route `GET/PUT /api/orgs/:orgId/model-access`: read for members, write with `org.manage`, validated, audited as `org.model_access_update`.
- [x] Hosts list API: distinct endpoint hosts from the registry with model counts.
- [x] Settings page: a **Model access** tab (all plans) with the two lists, each allow/deny, a searchable checklist, and a count of models each list hides.

### 3b. Layer 1 in the filter and on the server
- [x] Registry rows gain `creatorSlug` and `hostSlugs` (from enrichment). Pure `modelAccessGap(model, access)` in `lib/find/model-access.ts` (rows carry `hosts` with per-host prices rather than bare slugs); a model with no endpoint data fails a host list. The pickers pass `orgGap` and say which list hid a model.
- [x] Same rule for the judge picker, Quick Prompt, the registry browse page (marked, not hidden) and collections add-model (collections add from the registry page, so they get its marks).
- [x] Server: one `assertModelsMeetOrgAccess` next to `assertModelsAllowed`, called from `validateModelsExist`, `resolveSnapshotModels`, Quick Prompt, the judge check and drift alternatives. Refuse with a named error (Quick Compare stops silently dropping for this check).

### 3c. Compliance policies lose provider lists
- [x] Migration: copy existing `allowedProviders`/`deniedProviders` into `modelAccess.creators` (denies are unioned, allow lists intersected minus denies; only active policies, only when policies are enabled, never overwriting an existing creator list), then unset them.
- [x] Remove the fields from the schema, service, evaluator and tests, the Governance dashboard and the report service.

### 3d. Host-pinned routing and cost
- [x] Contracts (TS and Python): optional `hosting_only: string[]` per model and on the judge on benchmark and Quick Compare payloads, set only when a host list is set and the adapter is OpenRouter.
- [x] Execution plane sends `provider: { only, allow_fallbacks: false }`; OpenRouter's provider slugs are what `only` takes.
- [x] Execution plane returns the serving host and `usage.cost` for benchmark calls (fixes the gap) and the control plane stores them as it does for Quick Compare.
- [x] Price shown and used in cost projections = the cheapest allowed endpoint's price when a host list is set. Credits stay flat.

### Verify
- Unit: `modelAccessGaps` (each list, allow and deny, unknown endpoints), migration conversion, route validation.
- Service: benchmark run, Quick Compare, Quick Prompt and judge refuse a denied creator or a model with no allowed host; payload carries `routing.only` only for OpenRouter with a host list.
- Execution plane: request body includes `provider.only` and `allow_fallbacks: false`; benchmark results carry provider and cost.
- Browser: set "deny DeepSeek" and "allow only Amazon Bedrock", see the pickers' counts, try a refused run, clear both.

### Phase 3 review (2026-12-03)
- **Setting:** `organizations.settings.modelAccess`, edited on Settings → Model access and saved through `GET/PUT /api/orgs/:orgId/model-access` (audited). `PUT /api/orgs/:orgId` now refuses `settings.modelAccess`, `governance` and `operational`.
- **Filter:** `lib/find/model-access.ts` is shared by client and server. Pickers (benchmark shortlist, judge, Quick Compare) hide models and say how many each list hid; the registry marks them with the reason.
- **Server:** `assertModelsMeetOrgAccess` in benchmark create/update/run, the judge, Quick Compare (chosen models refused, top-N skips them) and Quick Prompt; drift alternatives filtered. Model refusals (org, project, compliance policy) are all 400s with a code via `modelRefusal`; policy refusals used to be 500s.
- **Routing and cost:** OpenRouter models get `hosting_only` when a host list is set, sent as `provider: { only, allow_fallbacks: false }`. A model with no allowed host is refused at dispatch (credits refunded), never sent unpinned. Benchmark results now record `provider`, `provider_cost_usd`, `generation_id` and `served_model`. Picker prices and recommendation cost projections use the cheapest allowed host; credits unchanged.
- **Policies:** migration 039 moves provider lists into the creator list and removes the fields everywhere.
- **Checks:** tsc clean; Svelte compile clean (except the pre-existing `_tenant-detail-template`); vitest 1303 passed; pytest 181 passed; build passes.
- **Browser (port 4323):** deny DeepSeek + allow only Amazon Bedrock saved; settings showed "hides 17 of 564" and 9 models with no hosting data; benchmark picker said "17 by the creator list, 509 by the hosting provider list" (38 left = Bedrock's count); prices matched Bedrock (Kimi K3 $3/$15 per 1M); the draft's two Grok models were flagged and the save was refused with a 400; registry marked models "Not allowed in this organization". Both lists cleared afterwards.
- **Not checked live:** a real OpenRouter run pinned to a host (would spend credits); covered by execution-plane tests of the request body and recorded host.

## Phase 4 build steps: one approved model per scenario, drift watch on the benchmark

Status: built 2026-12-04. Decisions 1–4 confirmed as recommended.

### Facts checked (2026-12-04)
- Approvals already live on benchmark records, not on the project:
  - `recommendation` holds the proposal and its status (proposed → approved / rejected / changes_requested / withdrawn), with `history`.
  - `approvedModel` is set by `promoteApproved` on the run and its definition.
  - Comments (`decisionComments`) are keyed by `benchmarkId`.
  - Approver rules come from `getApprovalSettings` / `decisionApprovers` and are per team.
  - So the workflow is already keyed by project (`projectId` on the benchmark). The scenario key is `benchmark.scenarioId`.
- Nothing ties approvals in one scenario together. Every benchmark keeps its own `approvedModel` for good. The overview (`project-home.ts:278`) and the Decide page just show the newest one, and older ones still look approved.
- Decisions made without a benchmark (`kind: "decision"`, from `decisionRecord`) store **no `scenarioId`**. So they fall under General and are missing from the overview's approved models. The Quick Compare they come from already has `scenarioId`.
- Drift watch is mostly built:
  - it is stored on the benchmark (`setDriftWatch`) and needs an `approvedModel`;
  - it is offered on the results page (`BenchmarkResultsDashboard`), the benchmark detail page and the Monitor page;
  - the route needs `benchmark.run`.
- What drift watch still lacks:
  - the route does not check project access;
  - it can stay on for a benchmark whose approval has since been replaced;
  - alerts link to the benchmark (`notifications.ts`) but carry no scenario.

### Decisions (confirmed 2026-12-04)
1. **Where the "current approval" lives:** keep it on benchmark records. A replaced approval gets `approvedModel.supersededAt`, `supersededBy` (the replacing benchmark id) and `supersededByActor`. There is no new collection; this matches Phase 1's choice to keep decisions on benchmarks. *Recommended.*
2. **Benchmarks and Quick Compares with no scenario:** they count as one scenario, General, with one current approval like any other. *Recommended.*
3. **Drift watch when an approval is replaced:** the old benchmark's watch moves to the new one with the same settings, and an audit entry and a note on both records say so. *Recommended*, so monitoring never silently stops. The alternative is to turn the old watch off and ask the person to turn it on for the new approval.
4. **Pending proposals in a scenario that gets a new approval:** leave them open. Approving one of them later replaces the current approval in turn. The review panel warns "Approving this replaces <model> (approved <date>)".

### 4a. Scenario on every decision
- [x] `decisionRecord` copies the Quick Compare's `scenarioId` (null → General). `proposeWithoutBenchmark` passes it.
- [x] One helper, `scenarioKey(scenarioId) = scenarioId ?? "general"`, used by the server and client.
- [x] Dev data: a one-off migration that sets `scenarioId` on existing `kind: "decision"` records from their Quick Compare.

### 4b. One current approval per project + scenario
- [x] `promoteApproved`, in one step: set the new `approvedModel`, then mark every other current approval with the same `projectId` and `scenarioKey` as replaced. That covers definitions, runs and decision records, but not the new benchmark's own definition or runs. Write an audit entry (`benchmark.approval.superseded`) and a `DecisionEvent` on the replaced proposal's history ("Replaced by <model> from <benchmark>").
- [x] Repository: `findCurrentApproval(projectId, scenarioKey)` and `listApprovalHistory(projectId, scenarioKey)`, with an index on `{ organizationId, projectId, scenarioId, "approvedModel.supersededAt" }`.
- [x] `decisionStatusOf` gains `superseded`. Decision history, the decision detail timeline and the decision brief show "Replaced by …" or "Replaces …".
- [x] The review panel (`RecommendationApprovalPanel`) and `approveOnSubmitIfAllowed` show or return the approval about to be replaced.
- [x] Project data for the UI: `approvalsByScenario[]` = `{ scenarioId, current, history[] }`, built on the server from the repository. `project-home.ts` stops working out "latest" on the client.

### 4c. Project UI per scenario
- [x] The Decide page lists approvals by scenario: the current model with its source (benchmark or Quick Compare), the approver and the prompt version, then a collapsed history of replaced approvals, then pending proposals for that scenario.
- [x] The overview and hub (`ProjectAllItemsPage`, `ProjectDetailPanel`) read `approvalsByScenario`, so decisions made without a benchmark now appear.
- [x] Org decision history (`/app/decisions`): a Scenario column and filter, with the Superseded status.

### 4d. Drift watch follows the current approval
- [x] `setDriftWatch` refuses to turn on a watch for a replaced approval: "A newer approval replaced this model. Watch <benchmark> instead."
- [x] When an approval is replaced, the old watch moves to the new benchmark (decision 3). For a `kind: "decision"` target, `functionalRecheck` is forced off, as today.
- [x] Drift scanner: skip benchmarks whose approval was replaced (`approvedModel.supersededAt` exists).
- [x] Drift-watch route: add the project access check that benchmark routes use (`findAccessibleProject`). The permission stays `benchmark.run`.
- [x] Alerts: store `scenarioId` on `DriftAlertDocument` and return it in `DriftAlertSummary`. The notification title becomes "<project> · <scenario title>", and it links to the benchmark as today.

### Verify
- Unit: `scenarioKey`; replacing in `promoteApproved` (same scenario is replaced; another scenario, another project and the same benchmark's own definition and runs are not); `decisionStatusOf` superseded; the watch moves and is refused on a replaced approval.
- Mongo service tests:
  - approve benchmark A, then benchmark B in the same scenario: A is replaced, `findCurrentApproval` returns B, and the history has both;
  - a decision made without a benchmark lands in the Quick Compare's scenario;
  - the drift-watch route returns 404 for a project the user cannot see.
- Browser: in one project, approve models in two scenarios, then approve a second model in one of them. The Decide page shows one current approval per scenario with the replaced one in history, drift watch moved to the new benchmark, and the overview lists a decision made without a benchmark.
- `astro check`, full Vitest, and pytest if the execution plane is touched (not expected).

### Out of scope
- Approval permissions specific to drift watch (later, as agreed).
- Approval at the scenario level without any benchmark or Quick Compare.
- Moving decisions to their own collection.

### Phase 4 review (2026-12-04)
- **One current approval per scenario:**
  - `promoteApproved` calls `supersedePreviousApprovals` (`approval-supersede.ts`). Every other current approval in the same project and scenario gets `approvedModel.supersededAt` and `supersededBy` (`{ benchmarkId, modelId, approvedBy }`) and a `benchmark.approval.supersede` audit entry.
  - This covers other benchmarks' definitions and runs, decision records and older runs of the same definition. The approving record and its own definition are left alone.
  - General = no scenario (`scenarioKey`, shared by client and server in `lib/find/approval-scope.ts`).
- **Decisions without a benchmark:** they take the Quick Compare's `scenarioId`.
- **Status and history:**
  - `decisionStatusOf` adds `superseded`. Decision history shows it as "Replaced" and gets a Scenario filter (`?scenarioId=`, `general` for none) and a Scenario label.
  - The decision timeline and brief add "Replaced by a newer approval" with the approver and the new model's name.
- **Review panel:** `GET review-recommendation` returns `replaces`. The panel warns "Approving this replaces the current approval for this scenario", and adds "Its drift watch moves to this model" when one was on.
- **Project UI:**
  - The Decide page is "Approved model per scenario": the current approval, then a collapsed "N earlier approvals". Pending proposals show their scenario.
  - The overview, Monitor and stats count only current approvals, and the card says "Approval replaced by a newer one".
- **Drift watch:**
  - It moves to the replacing approval: a run's definition, or the record itself; never re-run for a decision record.
  - `setDriftWatch` refuses a replaced approval, and the scanner skips them.
  - The route now returns 404 for a project the user can't see.
  - Alerts store `scenarioId`, and the notification title is "<project> · <scenario>".
- **Migration 040:**
  - sets the scenario on old decision records and drift alerts;
  - keeps the newest approval per project and scenario (a definition copy counts as the same approval) and moves watches;
  - adds an index. It is idempotent, and was applied to the dev DB.
- **Changed from the plan:**
  - No new `approvalsByScenario` API. The project's benchmark list already holds definitions and decision records, and the server now keeps one current per scenario, so `groupApprovalsByScenario` builds the view on the client.
  - Replacement is recorded on `approvedModel`, not as a `DecisionEvent`, because adding a status to the proposal state machine would affect review rules. The timeline reads it from `supersededAt`.
  - Pending proposals stay in "In review" with a scenario label instead of being nested under each scenario.
- **Found on the way:** the project overview showed an empty model name for decisions made without a benchmark, because `modelName` is `""` in the list mapper and `??` didn't fall through. Fixed with `||`.
- **Checks:**
  - `tsc` adds no errors (the existing test-support and `auth-state` ones remain);
  - `astro check` 0 errors;
  - Vitest 1,315 pass. New: `approval-per-scenario.test.ts` (8, Mongo), `groupApprovalsByScenario` (3), `driftAlertTitle` (1).
- **Browser (org 2, port 4321):**
  - `org2-user1` proposed General/Astra, Document Q&A/Astra and Document Q&A/Sol; `org2-admin1` approved the first two and turned on drift watch for Document Q&A/Astra;
  - the Sol review panel warned it would replace Astra and move its watch;
  - after approving, the Decide page showed Sol current with "drift watch on" and Astra under "1 earlier approval". Decision history marked Astra "Replaced", the scenario filter split Document Q&A and General, and the brief said "Replaced by a newer approval";
  - turning drift watch on for Astra was refused (400). Monitor and the overview listed only Sol and General/Astra.
  - The temporary project, decisions and Quick Compares were deleted afterwards. Their audit entries and notifications remain.
- **Not checked:**
  - a run-level approval in the browser (covered by the Mongo test with a definition and runs);
  - a drift scan producing an alert with a scenario (covered by the type and the title test only).
  - Self-approval stayed off in org 2; a member proposed and the admin approved instead.

## Phase 5 build steps: prompt chosen per benchmark (rec. 4, deferred in phase 2)

Status: built 2026-12-06, not committed. Decisions 1–4 approved as recommended.

### Facts checked (2026-12-06)
- **Quick Compare already chooses per run.** The wizard has a prompt select (`QuickComparePromptSelect`) and starts from the project pin. The record stores `promptTemplateId`, `promptTemplateVersion`, `promptTemplateEdited` and `promptVariables`, and `resolveForRun` checks the prompt belongs to the project. Nothing to build there except the default.
- **Benchmarks don't choose.** The wizard has no prompt step. At run time `resolvePromptSnapshot` takes the project pin (`project.pinnedPrompt`), except drift re-runs, which keep `approvedModel.prompt`. Each run stores `promptSnapshot` (template, version, name and body), so results already say which version ran.
- **Decisions made without a benchmark** take the project pin as their prompt (`proposeWithoutBenchmark` → `resolvePromptSnapshot`), not the prompt the Quick Compare actually used.
- **Other readers of the pin:**
  - the stage bar (`hasPinnedPrompt` marks the Prompt stage done);
  - the Decide page's "approved on prompt vN; the project now pins vM" warning;
  - the benchmark detail page's "(pin is now vN)" note;
  - the prompt delete guard and "pinned by" list (`prompt.service.ts`);
  - `PUT …/prompt-pin` and the Prompt stage page.

### Decisions (approved)
1. **The pin becomes the project's default prompt.** It pre-fills new benchmarks and Quick Compares, and nothing reads it at run time. It is renamed "Default prompt" in the UI; the API and field names stay. *Recommended:* it keeps the Prompt stage meaningful and changes the least. The alternative is to remove the pin entirely and have the Prompt stage just list prompts.
2. **The choice lives on the benchmark definition** as `promptChoice: { templateId, version } | null`, where null means no prompt (dataset inputs sent as they are, as today with no pin). Every run of that definition uses it. Drift re-runs keep the approved version, as today.
3. **A newer version doesn't switch over by itself.** When the chosen prompt has a newer version, the benchmark page says "v4 is available" with a "Use v4" button that updates the choice. *Recommended*, so results stay comparable across runs.
4. **Existing benchmarks:** a migration copies the project pin into `promptChoice` on every non-archived definition that lacks one. Then the fallback to the pin is removed.

### 5a. Server
- [x] `BenchmarkDocument.promptChoice` on definitions, in the create/update input and API, validated like `resolveForRun`: the prompt belongs to the same project and the version exists. It can change after runs exist, since each run's `promptSnapshot` records what that run used.
- [x] `resolvePromptSnapshot`: drift → approved version; otherwise → `definition.promptChoice`; otherwise none. Remove the project-pin fallback. The error message names the benchmark's prompt, not the pin.
- [x] A new benchmark is created with `promptChoice` = the project default (decision 1), unless the request gives one (including null).
- [x] `proposeWithoutBenchmark` takes the Quick Compare's `promptTemplateId` and `promptTemplateVersion` as the decision's prompt, and none when the Quick Compare had no template.
- [x] Prompt delete guard and "used by" list: count projects that default to the prompt **and** non-archived definitions that choose it.
- [x] Migration 041 (decision 4).

### 5b. Benchmark wizard and pages
- [x] Run step: a "Prompt" field before metrics. It lists the project's prompts with their versions (reusing `QuickComparePromptSelect` or its list API), has a "No prompt" option, and starts on the project default. It shows the prompt body read-only.
- [x] Check against the dataset as the run does (`assertPromptFitsSamples`), so a prompt whose slots the dataset can't fill is flagged in the wizard, not at run time.
- [x] Benchmark detail page:
  - show the chosen prompt and version;
  - offer "vN is available · Use vN" (decision 3);
  - the run list keeps showing each run's own version;
  - replace "(pin is now vN)" with "(the benchmark now uses vN)".
- [x] Decide page: compare the approved version with the benchmark's choice, not the project default ("Approved on v2; this benchmark now uses v3. Re-run it and approve again to ship v3.").

### 5c. Project default
- [x] Prompt stage and copy: "Pin" → "Set as default", "Pinned vN" → "Default vN". Explain: "New benchmarks and Quick Compares start with it. Each one can pick another."
- [x] The stage bar still treats a default as "Prompt done"; a project whose benchmarks choose prompts without a default also counts as done.
- [x] The Quick Compare wizard keeps starting from the default (no change beyond copy).

### Verify
- Unit: `resolvePromptSnapshot` order (drift, choice, none); the migration copying the pin; the delete guard counting definitions; a decision without a benchmark taking the Quick Compare's version.
- Mongo service: two benchmarks in one project with different prompts run with their own snapshots; changing the project default doesn't change a benchmark's next run; a prompt from another project is refused.
- Browser: create two benchmarks with different prompts and check the run step, the detail page and the run snapshot. Publish a new prompt version and use "Use vN". Change the default and confirm existing benchmarks keep their choice. Check that a decision without a benchmark shows the Quick Compare's prompt version.

### Out of scope
- Prompt variables per benchmark (benchmarks fill slots from dataset inputs, as today).
- Comparing two prompts in one benchmark run (prompt A/B testing).
- Copying prompts between projects.

### Review (2026-12-06)
- **Server.** `promptChoice` on definitions (schema, repository, create/update API with `readPromptChoice`, 400 on a bad or foreign choice). New benchmarks start from the project default unless the request names one. `resolvePromptSnapshot` is drift → approved version, else the benchmark's choice, else none; the pin fallback is gone. Copies keep the source's prompt (a copied run uses the version that run sent). Decisions without a benchmark record the Quick Compare's own version, or none when its text was edited.
- **Delete guard.** `PromptPinnedError` counts project defaults and live (non-run, non-archived) benchmarks; past runs don't block, since each keeps its own copy of the text.
- **Migration 041** gave existing non-archived definitions their project's pin. Applied to the dev DB; the one QA draft in org2 got `QA refund prompt v1`.
- **UI.** `BenchmarkPromptPicker` in the wizard (prompt, version, body, missing-slot warning that blocks the run). Benchmark page: Prompt row, "vN is available · Use vN", and runs labelled "(the benchmark now uses vN)". Decide page compares the approval with the benchmark's choice. "Pin" copy became "default prompt" on the Prompt stage, prompt page panel, Quick Compare wizard, stage bar and checklist; a benchmark with its own prompt also counts the Prompt stage done.
- **Checks.** 1,324 tests pass (new `prompt-choice.test.ts`: parsing, default/explicit/none, foreign and missing versions refused, default change leaves benchmarks alone, drift/choice/none order, deleted-version errors, migration 041; plus delete-guard and Quick Compare version cases). tsc and astro check: 0 errors.
- **Browser** (org2 admin, QA check project): the page showed v1 and offered "Use v2" after a temporary v2 was added; clicking it saved v2 and the page showed v2 after reload; the wizard listed the prompt as "project default" with "v2 (latest)" and flagged the dataset's missing `{{question}}` slot; the Prompt stage showed the new default wording. The temporary v2 was then removed and the draft set back to v1.
- **Not checked in the browser:** the Decide page stale-prompt note (no approved benchmark with a prompt in the dev data), and a full benchmark run sending the chosen snapshot (covered by the service tests).

## Build order
1. Project rename and data model (rec. 1, 4). Everything else depends on `projectId`.
2. Scenario on benchmark and Quick Compare, and the three-layer filter (rec. 2, 3, 7).
3. Org model access setting (creator and hosting provider lists), removal of provider lists from compliance policies, and host-pinned OpenRouter routing and pricing (rec. 5, org level).
4. Project approvals per scenario and drift watch on the benchmark (rec. 5 project level, rec. 6).

## Verify (each phase)
- Control-plane tests and Astro check pass, with new tests for the shared filter (each layer and their combination) and for project-only dataset/prompt access (a second project cannot read them).
- Browser check: create a project, run a Quick Compare and a benchmark with different scenarios, confirm the model list changes per scenario and hides creators the org has not approved, approve a model per scenario, and turn on drift watch.
- A server request for a model from a denied creator, or with no allowed hosting provider, is rejected.
- With a hosting list set, the OpenRouter request carries only the allowed endpoints with fallbacks off, the recorded host matches, and the charge uses that endpoint's price.

## Out of scope
- Sharing or copying datasets and prompts across projects.
- Approval permissions for drift watch.
- Custom (non-catalog) scenarios.

---

# Simplify Quick Compare results

## Plan
- [x] Inspect the linked run and identify competing actions and duplicate model information.
- [x] Default to response review. Group preference and follow-up actions separately, with comparison settings and run details available on demand.
- [x] Verify desktop and narrow layouts, blind review, historical preference selection, rerun setup, and the control-plane checks.

## Review

- The linked run showed preference controls on the response cards and again in a duplicate model list and preference panel. The default view now shows the responses and comparison vote. The second view holds preference selection, benchmarks, test cases, and collections.
- Short responses size to their content. Two-model runs show both names without redundant selectors. Blind review, all responses, rankings, and run history remain available on demand.
- In Chrome, checked the linked run on desktop and at 390 px. Verified mobile response switching, blind review, viewing current and past models in the preference picker, opening follow-up forms, keeping the test case answer between views, and entering and leaving rerun setup. The browser check used the existing run without submitting changes. The shared admin header still overflows in the narrow assumed-organization view.
- All 1,258 control-plane tests passed, including the 69 focused tests. Astro reported zero errors and warnings. A fresh load and interaction check produced no browser console errors.

---

# Staged registry row actions

## Plan
- [x] Reproduce the hidden row actions with the filters open at the current browser width.
- [x] Put the review action below the model name so it appears beside the selection checkbox on initial view.
- [x] Verify visibility with filters open and closed, then open a row's promotion preview and run the control-plane checks.

## Review

- All three row actions were visible without horizontal scrolling at the current browser width, with filters open and closed. Opening a row action showed the promotion preview.
- All 42 focused tests passed. Astro reported zero errors and warnings.

---

# Staged registry model selection

## Plan
- [x] Reproduce selection from the staged registry and distinguish disabled rows from a checkbox that fails to respond.
- [x] Allow a zero context window for explicit decision output using stored modalities. Keep the positive requirement for chat and text generation.
- [x] Verify individual selection, page selection, and the promotion preview through the registry UI. Verify invalid chat and unclassified structured output with regression tests.
- [x] Run the full control-plane test suite.

## Review

- The three existing Respan models were blocked because OpenRouter reports a context length of zero for their `decisions` output. The validator now uses the recorded output modality when evaluating zero context.
- The browser confirmed individual selection, page selection, all three models in the promotion preview, and clearing the selection. The preview was closed before publishing.
- The regression reproduced `INVALID_CONTEXT_WINDOW` before the change. The full suite passed all 1,258 tests, and `pnpm astro check` reported zero errors and warnings.

---

# Dataset row opens the full record

Sample tables on Datasets truncate input and expected text. A row click opens the shared slide-over with the full record.

## Review
- [x] Dataset sample rows and sample-catalog preview rows open `GuideSlideOver`.
- [x] The panel shows the full input, expected output, and any other fields on the record.
- [x] Datasets now live inside a project (`/app/projects/:id/datasets`); the row slide-over is unchanged.

---

# Hide @preset from provider lists

OpenRouter `@preset/...` ids are routing configs. The registry refresh skips them, retires an existing `@preset` provider, and provider lists ignore that prefix.

## Review
- [x] A refresh does not ingest `@preset/...` and does not count it as a fetched model.
- [x] An existing `@preset` provider, its staged model, and its inference model are marked inactive.
- [x] A real provider in the same refresh stays active.
- [x] Provider queries and inference browse skip `@preset` the same way they skip `~` aliases.

---

# Registry host duplicates

OpenRouter routing tags were counted as separate hosts. A model is one host per provider when provider, quantization, and price match.

## Review
- [x] AssemblyAI TTS 1 resolves to one AssemblyAI row and a host count of 1.
- [x] Different prices or quantizations stay as separate quotes, and the host count is still distinct providers.
- [x] A regional route with the same quote merges into one row and keeps the better uptime and completion limit.

---

# Pending invite link and signup guard

Admins can copy an invite URL from Pending Invites. Signup for that email is rejected unless the request carries the matching invite token, so a new organization is not created beside the invite.

## Review
- [x] Pending Invites shows the accept URL and a Copy button.
- [x] Email signup without that token returns the pending-invite message and does not create a user. Signup with the token still creates the account so the invite page can accept it.
- [x] Expired and already accepted invites do not block signup.

---

# Model matcher reruns keep every run

A finished match can be run again with a different model set. Each finished run keeps its models and outputs. The winner can be any successful model from any run.

## Plan
- [x] Archive the finished run, including model names, instead of replacing its outputs.
- [x] Accept a new model list on rerun. The match page can add and remove models before the next run.
- [x] Let the winner point at a model on any finished run, including while a newer run is in progress.

## Review
- Flow tests cover a same-model rerun, a rerun that drops a model, and choosing a winner from an earlier run while the latest run is still queued.
- A finished match opens on the same model picker used for a new match. Current models are already selected. Clicking a catalog row adds or removes it, and the credit line follows the selection. Run again does not ask for a browser confirmation. The prompt is on the Prompt tab of that same picker.
- Edit on the match list and in the winner drawer opens that match page. The list no longer replaces the prompt with an inline editor.

---

# Shared workflow log directory

The execution plane writes `execution-plane.log` into the same directory as `control-plane.log`. Locally that is the repo `logs/` folder (`EXEC_LOG_DIR=../../../logs`, resolved from the service directory). In production both containers mount one absolute path and set `LOG_DIR` and `EXEC_LOG_DIR` to it. The admin logs page reads both files from the web process.

## Review
- [x] A relative `EXEC_LOG_DIR` resolves from the execution-plane service directory, so uvicorn's working directory does not create a second `logs/` folder.
- [x] An absolute `EXEC_LOG_DIR` is used as given, which is the production shared disk.
- [x] `GET /api/admin/logs` lists both files. A shared directory is not read twice under the control-plane file name.

---

# Execution-plane request trace

A call from the web process to the execution plane writes the request id that was sent and the request params.

## Review
- [x] Every execution-plane `fetch` goes through `executionPlaneFetch`. The id is the browser request id when one exists, and it is sent on `x-request-id`.
- [x] The control-plane line is `execution plane request` with `requestId`, method, path, and `params`. Secret fields in the body are stored as `[redacted]`. The response line repeats the same id and the status.
- [x] The browser response echoes `x-request-id`. The logs page shows that id on the line and the params in the detail drawer. Search matches the id and values inside params.
- The execution plane does not yet copy `x-request-id` into its own log lines. Join those files on job id until it does.

---

# Superadmin log file viewer

Read `control-plane.log` and `execution-plane.log` (and their rotations) on a superadmin page so a failed workflow can be filtered without opening the server.

## Plan
- [x] Read only regular files inside the configured log directories. Skip symlinks and path-like file names.
- [x] Normalize pino and structlog lines: time, level, tenant, user, action, workflow.
- [x] Filter by tenant, user, action, level, service, workflow, and time. Sort by time, tenant, user, action, and level.
- [x] Superadmin page at `/app/admin/logs` with the same filters and a line detail drawer.
- [x] Redact secret fields again when the line is shown.

## Review
- `GET /api/admin/logs` is superadmin-only. A team member who opens `/app/admin/logs` is sent back to the app, and the Logs nav item is not shown.
- The reader was checked against `logs/control-plane.log`: tenant filter kept a single organization, and action sort was alphabetical.
- Route logs store the tenant on `params.orgId`. The viewer lifts that onto the tenant column.
- File mode is off unless `LOG_SINK=file` (and `EXEC_LOG_SINK=file` for the execution plane). Existing files are still shown. The page says so when the directory has no log files.
- The signed-in browser session for this check was a team member, so the filter controls were not clicked as a superadmin.
- Request id is an exact filter and its own column. Clicking an id opens that trace in time order and writes `?requestId=` on the page URL. Lines that share the job id and have no request id are included, because the execution plane does not copy `x-request-id` yet.

---

# Platform model defaults and run provenance

Superadmin chooses the platform model for a use case. Every run records the model that actually ran, and that snapshot is what the UI shows.

Env stays the fallback. `SYNTHESIS_INFERENCE_ID` is unset today, and `EXEC_SYNTHESIS_MODE=mock`, so synthesis never calls a model. Eval and model matcher already use the models the user picks. Synthesis is the platform-owned slot.

## Provenance snapshot

Store this on the run at dispatch time. Do not look it up again from the live catalog when rendering.

- `requestedInferenceId` — id sent to the provider, or null
- `displayName` — catalog name at dispatch time
- `providerSlug`
- `runner` — `mock` or `live`
- `servedModel` — provider-reported id when it differs from the request

Multi-model runs (eval, model matcher) store one entry per model. Mock runs say the mock runner was used and no model was called. Older rows with no snapshot say "Model was not recorded."

## Plan

### 1. Shared model identity
- [x] Add a small shared type and formatter for the snapshot (`requestedInferenceId`, `displayName`, `providerSlug`, `runner`, optional `servedModel`)
- [x] Resolver: global `systemConfig` key wins, then the env var for that use case, then unset
- [x] First use-case key: `platformModels.goldenSynthesis` (string inference id). Leave room for more keys without a new page
- [x] Store inference ids only. Credentials stay on provider connections
- [x] Audit the config write through the existing `system.config_update` path

### 2. Superadmin settings page
- [x] Page at `/app/admin/platform-models`, linked from the admin nav in `AppLayout.astro`
- [x] List each platform use case, the effective model, and where it came from (settings or env)
- [x] Picker limited to inference models that have an active provider connection
- [x] Save, clear (fall back to env), and show the current `EXEC_SYNTHESIS_MODE` as read-only. A saved model is not called while synthesis is mock
- [x] Superadmin-only, same gate as `/api/admin/config`

### 3. Golden synthesis uses the setting
- [x] `GoldenSynthesisService.buildBackendPayload` resolves the model through the shared resolver instead of reading `SYNTHESIS_INFERENCE_ID` only
- [x] Persist the snapshot on `goldenSynthesisJobs` when the job is created
- [x] Copy inference id and display name into each sample's `synthesisMetadata` on commit
- [x] API Console synthesis presets (`from_contexts`, `from_documents`) inject the same resolved model
- [x] If the operator edits the console body, the job result still reports the model on the payload, or mock when `EXEC_SYNTHESIS_MODE` is mock
- [x] Live mode with no model still fails with `model_required`. Mock mode ignores the model and records `runner: "mock"`

### 4. Show the model on every run
- [x] **Synthesis:** review step, saved dataset rows, and admin `SynthesisDetailPanel` show display name, inference id, and runner
- [x] **Eval:** snapshot inference id and display name on the run at dispatch (today only catalog `modelIds` are stored, and the dashboard re-fetches the current name). Show that snapshot on the results dashboard, report, and `EvalRunDetailPanel`. Show `servedModel` when the provider id differs. Admin detail lists models, not only the count
- [x] **Model matcher:** results and `ModelMatcherDetailPanel` show inference id next to the display name already stored on the match. Record `runner` and `servedModel` when the provider returns one
- [x] **Quick prompt:** history and the run view show the stored `inferenceId` and `displayName` (already on the document)
- [x] **Drift re-eval:** the new eval run uses the same eval snapshot, so the champion and challengers stay visible after a registry rename
- [x] **Spend rows:** prefer the snapshot display name over a live catalog lookup
- [x] Historical eval and matcher rows with no snapshot fall back to the catalog name, then "Unknown model" plus the stored id. Historical synthesis rows say "Model was not recorded"

### 5. Tests and docs
- [x] Resolver tests: settings override, env fallback, unset
- [x] Synthesis job stores the snapshot and sends that inference id on the execution-plane payload
- [x] Console preset includes the same id
- [x] Eval and matcher dispatch persist the snapshot and do not change it if the catalog model is later renamed
- [x] UI states: live model, mock runner, missing historical snapshot
- [x] Short note in golden-synthesis config docs: settings override, env fallback, mock mode does not call the model

## Out of scope
- Changing `EXEC_SYNTHESIS_MODE` from the settings page. The execution plane reads that from its own env
- Per-org model overrides. Global only for this pass
- Storing API keys in `systemConfig`
- Backfilling a model onto old synthesis jobs

## Review
- Settings override `platformModels.goldenSynthesis` wins over `SYNTHESIS_INFERENCE_ID`. Superadmin page is `/app/admin/platform-models`.
- Synthesis jobs store the snapshot and copy it onto committed samples. The execution plane returns `scenario` so mock runs say the model was not called.
- Eval runs store `modelSnapshots` at dispatch. Matcher stores `runner`. Results, reports, dataset rows, quick prompt, spend, and admin ops show the stored model.
- Tests: platform-model resolver and labels, eval flow, matcher flow, provider-cost, execution-plane synthesis and admin overview.

---

# Org operational settings & background jobs

## Plan
- [x] Schema: `settings.operational.auditLogRetentionWeeks` override (`null`/absent = plan default)
- [x] Plan defaults (weeks): free=1, starter=2, growth=4, business=12, enterprise=26
- [x] Resolver: `resolveAuditLogRetentionWeeks(org)` via `normalizeOrganizationPlan`
- [x] Feature flags / rate limit / maintenance window via org-scoped `systemConfig`
- [x] Superadmin detail API returns `operational` payload
- [x] `PUT /api/admin/organizations/[orgId]/operational`
- [x] TenantDetail Operational controls UI
- [x] Docs: audit retention weeks-based
- [x] Focused tests for defaults, override, clear-override

## Background jobs backlog (not implemented yet)
- [ ] Wire ops maintenance jobs into `POST /api/internal/maintenance`
- [ ] **Audit log cleanup**: per-org purge/archive where `timestamp < now - resolveAuditLogRetentionWeeks(org)`
- [ ] Respect maintenance window cron when pausing non-critical workers (future)
- [ ] Orphan file / soft-delete prune (architecture cleanup jobs)

## Review
- Schema: plan retention weeks 1/2/4/12/26 + `resolveAuditLogRetentionWeeks`; operational overrides on org settings.
- Admin: detail includes `operational`; `PUT .../operational` writes retention + org-scoped systemConfig flags/rate/maintenance.
- UI: TenantDetail Operational controls (defaults vs overrides).
- Tests: 8 operational + 28 admin = 36 passing.
- Backlog: audit cleanup job documented; not implemented.

---

# Model Matcher Results: Compare & Rate UX

---

# Model Matcher Results: Compare & Rate UX


## Plan
- [x] Dual-pane fixed-height comparator (sync scroll, pickers, expand/focus)
- [x] Pairwise vote bar + optional stars; persist judgments (user + llm_judge)
- [x] Live leaderboard (Elo + W–L); Confirm winner → setWinner
- [x] Gallery mode with truncated cards → Open in Compare

## Review
- Schema: `judgments[]` on match docs; `POST .../judgments` API
- Ranking: `matcher-preference-ranking.ts` (Elo + champ-vs-unrated queue)
- UI: Compare (55vh panes, sticky vote bar) + Gallery + Leaderboard + Save winner
- Tests: ranking unit + flow `addJudgment` (18 passing)

## Phase 0: Economic Foundation

### Plan
- [x] Centralize explicit projected, observed test-run, and platform-credit semantics
- [x] Persist scoped workload profiles and pricing snapshots
- [x] Reuse workload math in analysis, recommendations, evaluations, and budgets
- [x] Add migration, API, compatibility fields, documentation, and focused tests

### Review
- Added org/team/workspace profile precedence with tenant-scoped storage.
- Removed evaluation test-cost scaling as a monthly projection.
- Verified 10 focused and evaluation integration tests; changed-file lint is clean.
- Full Astro check remains blocked by 83 pre-existing repository errors.

## Phase 2: Portfolio Guardrails

### Plan
- [x] Persist scoped cost guardrails and override records
- [x] Build org-level planning aggregation and optimization signals
- [x] Add Planning route, navigation, RBAC, and guardrail controls
- [x] Enforce warning-first guardrails at recommendation/champion selection
- [x] Add migration, focused tests, and FinOps documentation
- [x] Run focused tests, lint, and repository checks

### Review
- Added org/team/workspace guardrail inheritance, warning-first selection enforcement, and audited overrides.
- Added the Planning page/API with champion economics, workload profiles, distinct credit/test-run categories, constrained alternatives, and overlap signals.
- Focused FinOps tests pass (11/11); changed-file lint is clean; `git diff --check` passes.
- Full Vitest run passes 611/614 tests; three unrelated existing suites fail (audit action casing, Stripe credit expectation, and sample dataset cap).
- Full Astro check remains blocked by pre-existing repository-wide type errors; no Phase 2 file diagnostics were reported.

## Phase 3: Governance Foundation

### Plan
- [x] Add tenant-scoped compliance policy CRUD and shared evaluator
- [x] Enforce policy across matching, recommendations, evaluations, and planning
- [x] Add org audit API/UI and unified decision timeline
- [x] Add compliance posture dashboard and Governance navigation
- [x] Add RBAC, feature enforcement, migrations, tests, and docs
- [x] Run focused and repository checks

### Review
- Added HIPAA/GDPR/SOC2 policy CRUD with region/provider allow/deny rules and manual review for unknown metadata; EU AI Act is intentionally excluded.
- Applied the shared evaluator to workspace matching, Model Matcher, recommendations, evaluation candidates, and portfolio alternatives.
- Added the org Governance route with current-policy/current-registry champion posture, drilldowns, policy administration, and append-only audit filters.
- Unified recommendation, winner, champion, override, policy, and role audit events in decision timelines; added tenant-safe indexes and RBAC backfill.
- Governance regression suite passes 95/95 and the broader affected suite passes 80/80. Full Vitest is 618/620 with two unrelated existing billing/dataset failures.
- `git diff --check` and changed-file diagnostics pass (two pre-existing Tailwind suggestions remain). Full build/check remain blocked by unrelated existing synthesis import and repository type errors.

---

# Superadmin model and source provenance

## Plan
- [x] Provenance classification helpers and aggregation service
- [x] `GET /api/admin/provenance` hidden from non-superadmins
- [x] Provenance page: summary, charts, source table, filterable model table
- [x] Same provenance block on staged model detail

## Review
- Derived field ownership from `primarySource`, direct aliases, OpenRouter, and Artificial Analysis. Legacy rows stay visible as Unrecorded.
- Page and API are superadmin-only. A team-admin session is redirected to 404 and the API returns `NOT_FOUND`.
- Provenance tests: 10/10. Dev catalog aggregation returned 568 staged models.

---

# Execution plane production launch

Live plan: `src-api/IMPLEMENTATION-PLAN.md`. Poll stays the web contract. Callbacks run when `EXEC_CONTROL_PLANE_URL` is set. Sandbox containers, BullMQ, DeepEval, TruLens, LangSmith, and Bedrock SDKs are withdrawn.

## Plan
- [x] `/readyz` fails when the job database is unreachable
- [x] Web clients unwrap FastAPI `detail.error` so a missing eval refunds and a missing synthesis job fails
- [x] GitHub Actions job runs ruff, black, and pytest
- [x] Plans and `apps/execution-plane/docs/` match the durable job store and live runners

## Review
- `/readyz` pings the job database. Missing eval and synthesis jobs fail from the FastAPI `detail` envelope. CI runs ruff, black, and pytest.
- Eval callbacks: `ControlPlaneClient` posts status, trace, and result to `/api/internal/evaluations/{runId}/...` when `EXEC_CONTROL_PLANE_URL` is set. Result posts are idempotent. A completed status does not mark Mongo completed before the rows exist. Poll still works with the URL empty.
- `GET /metrics` is Prometheus text. Production env template is `.env.production.example`. Operator steps are in `services/execution-plane/docs/runbook.md`.
- Pytest: 69 passed. Ruff passed. Callback decision tests passed.
- Still an operator step, not code: fill the production secrets and run one live-provider eval, synthesis, and trial against MongoDB. Stay on one replica until the lease test has been run against that database.

---

# Workflow debug logs

System admins choose one sink per process: rotating local files or Splunk HEC. Stdout stays the default so containers keep their current collector.

## Plan
- [x] Execution plane: `EXEC_LOG_SINK=stdout|file|splunk`, rotate at `EXEC_LOG_MAX_BYTES`, keep `EXEC_LOG_BACKUP_COUNT` files
- [x] Control plane: `LOG_SINK` with the same rotation and Splunk settings, default file `control-plane.log`
- [x] Bind `workflow`, `org_id`, `run_id` / `job_id` on eval, synthesis, and model matcher runs
- [x] Redact secret field names. Do not log prompts or dataset text
- [x] Document the admin knobs in the execution-plane env example and runbook

## Review
- Support follows one run by `org_id` plus `run_id` or `job_id` from accept (`phase=accept`) through `workflow_finished`.
- File rotation deletes the oldest file past the configured count. A single log line larger than the cap can still land in a new file.
- Splunk failures are reported on stderr and do not fail the workflow. The HEC token is not written to the event.

---

# Tenant feature canaries

Superadmin releases a feature to nobody, selected tenants, or everyone. Billing plans stay as they are.

## Plan
- [x] Release flags resolve off until a global row says selected or all. An org force on/off wins.
- [x] `/app/admin/features` edits Model Matcher, Evaluations, and Evaluation Drift Monitoring first, then the plan flags.
- [x] Tenant page still force on/off, and labels the platform setting for release flags.
- [x] Model Matcher, evaluation pages and APIs, and drift access follow those flags.
- [x] Tests cover resolution, drift access, evaluation gating, and saving a selected-tenant list.

## Review
- Unset release flags are off for every plan, including paid. Set All on Features after deploy if current customers should keep Model Matcher, Evaluations, and drift monitoring.
- Plan flags (API access, SSO, webhooks, and the rest) still follow the subscription until a global row overrides them.
- Stored runs stay in the database. A hidden feature returns 403 before a new run is charged.
- Saving a selected list clears an older force-off for those tenants. Workspace Home treats a disabled Evaluations flag as hidden, not as a page error.

# Workspace model selector — phase 3: prompt as input

Spec: the "Workspace as Model Selector — UX Spec" doc, rollout phase 3. One pinned prompt per workspace; cases render through it as a template.

## Plan
- [x] Prompt templates keep immutable versions; a body edit adds a version. Deleting a pinned prompt is blocked.
- [x] API: read one version (`/prompt-templates/:id/versions/:version`) and list pinning workspaces (`/pinned-by`).
- [x] Shared `{{slot}}` renderer (`lib/prompt-template-render.ts`): case input, question aliases, context; never expected answers.
- [x] Workspace pin: `pinnedPrompt { templateId, version }` on the preset, `PUT/DELETE /presets/:id/prompt-pin`, Prompt stage UI (pin, unpin, move to newer version), "Pin to workspace" on the library prompt page.
- [x] Stage bar locks Shortlist until a prompt is pinned (unless a shortlist already exists); checklist gains "Pin the prompt".
- [x] Python runner renders the template per case (mirror of the TS rules); no slots = template as system message, case input as user message. Contract gains `eval_config.prompt`.
- [x] Benchmark runs snapshot the pinned version, block on unfilled slots, and send the prompt. Quick Compare starts from the pin and records its version.
- [x] Approval copies the run's prompt version; drift re-runs use it. Decide and results show "Ran on vN, pin is vM".
- [x] Verify: type check, unit tests, Python tests, browser check of pin → Quick Compare → benchmark run.

## Review
- Unit tests: 1,090 pass; the same 13 pre-existing failures (credits, drift, guardrails, RBAC counts). New: renderer, stage lock, checklist step, payload prompt, prompt versions, delete guard, run binding.
- Python: 133 pass, including 7 for per-case rendering and message shape.
- Type check: 78 errors, identical per file to before phase 3.
- Browser (org2 test admin): pin from the Prompt stage unlocks Shortlist; New Quick Compare starts from the pinned text with one input per slot; editing the prompt adds v2 while the pin stays on v1 with "Move pin to v2"; deleting a pinned prompt returns 409.
- Not exercised end to end: a benchmark run with a pinned prompt (the test org has no credits or dataset). The payload, renderer and slot check are covered by tests.
- Drift re-runs send the approved run's prompt version; runs with no pin behave as before.


# Workspace model selector — phase 4: task types and field scoring

Spec: "Datasets for real use cases" and rollout phase 4. No new infrastructure: scoring stays in the execution plane, results reuse the existing score maps.

## Plan
### Data
- [x] Dataset gains `taskType`: `document_qa`, `field_extraction`, `classification`, `summarization`, `chat_agent`. Image Q&A waits for file inputs (phase 6).
- [x] Extraction datasets gain `fieldSchema: [{ name, type }]`, type one of `text`, `number`, `money`, `date`, `list`. Suggested from the cases' expected JSON, editable.
### Scoring (execution plane)
- [x] Normalizers per type: text (case, spacing, trailing punctuation), number, money (symbols, separators, 2 decimals), date (common formats to ISO; an ambiguous date counts if either reading matches), list.
- [x] `field_accuracy`: share of schema fields correct per case; each field also stored as `field:<name>` (1 or 0).
- [x] `line_item_f1`: F1 over list fields, items matched after normalizing.
- [x] Aggregation averages `field:*` keys per model, so the summary carries per-field accuracy.
- [x] Run request carries `dataset.field_schema`; contract and TS mock updated (mock emits field scores for local dev).
### Control plane
- [x] Metric definitions for both metrics; extraction datasets default to field accuracy, line-item F1 and JSON validity.
- [x] A run stops before it starts when an extraction dataset has no fields, or a case's expected output isn't a JSON object.
### UI
- [x] Task-type picker as the first question when creating a dataset (upload, generate, template).
- [x] Field editor on extraction datasets (name, type), pre-filled from the cases.
- [x] Results: field × model grid (rows are fields, columns models, % correct, best per row marked).
### Verify
- [x] TS and Python tests for normalizers, metrics, aggregation and run checks; type check; Python suite; browser: create an extraction dataset, edit fields, see the grid on a mock run.

## Review
- Unit tests: 1,098 pass with the same 13 pre-existing failures. New: task types and field lists, suggestions, run checks, payload `field_schema`, grid rows.
- Python: 142 pass, 9 new (normalizers, field and line-item scores, aggregation, ranking by field accuracy).
- Type check: 78 errors, identical per file to before phase 4.
- Browser (org2 test admin): the upload drawer opens with "What are you testing?"; a receipt dataset suggests merchant/text, date/date, total/money, line_items/list and saves them.
- Templates set a task type from their dataset family (rag, safety, agent/conversation); extraction is never guessed because it needs fields.
- Not exercised end to end: a scored run and the grid on screen. The reset database has no promoted catalog models (15 staged models await promotion by a superadmin), so no benchmark can pick models. Payload, scoring, mock output and grid rows are covered by tests.
- Organization 2 has 200 local play credits (admin_grant) for that check.


---

# Phase 5: Realistic document Q&A

Spec: "Workspace as Model Selector — UX Spec", Rollout phase 5 and "Document Q&A requirements".
Today, cases generated from documents are `text_generation`, use one whole document as their context, and include no unanswerable or multi-hop questions. Chunks carry no numbers, so a model cannot cite them.

## Plan
### Generation (execution plane, live and mock runners)
- [x] Chunk each document into passages of about 800 characters, split on paragraphs, with ids `doc:n`. Fix `.docx` text extraction using the standard library (unzip `word/document.xml`); no new dependency.
- [x] Each case's context is its answer chunk(s) shuffled among distractor chunks from the same documents, 6 chunks by default (5 to 10). Retrieval stays fixed per case.
- [x] Question mix with defaults of 15% unanswerable and 20% multi-hop, the rest single-chunk lookup:
  - a multi-hop question needs two chunks;
  - an unanswerable question is on-topic but not answerable from its chunks, with `answerable: false`.
- [x] Each draft returns `question_type`, `answerable` and `answer_chunks` (indexes into its context). Options gain `context_chunks`, `unanswerable_share` and `multi_hop_share`. The JSON contracts, Zod, Pydantic and the TS mock are all updated.
### Saving (control plane)
- [x] `normalizeSynthesisDraft` saves `kind: "rag"`, `reference`, `answerable` and `questionType`, and stores the answer chunks as `referenceContexts` (the existing gold-passage field, so Ragas imports highlight the same way) rather than adding `metadata.answerChunks`. The dataset family becomes `rag`, so the default metrics become faithfulness, factual correctness and abstention.
- [x] The generation settings form adds "Chunks per case" and the unanswerable and multi-hop shares, which are editable before generating. The credit estimate is unchanged because the number of questions is unchanged.
### Citations
- [x] Number the chunks wherever a case's chunks reach the model, as `[1] …`, `[2] …`. This covers the `{{context}}` slot and the no-template system message, in TS and Python together. The renderer tests pin the format.
- [x] `citation_accuracy` (LLM judge, using the existing judge client):
  - find the `[n]` citations in the answer;
  - for each cited sentence, ask whether the cited chunks support it;
  - score the share of cited sentences that are supported.
  - An answer with no citations is not scored for that case (null, not 0), so the metric only counts when the prompt asks for citations.
  - Added to the metric definitions; the mock gets a range. It is offered for Document Q&A but not on by default.
### Production log import
- [x] A "Production logs" import format, chosen explicitly in the import panel rather than guessed from column names. Each row has a query, retrieved chunks and an optional answer. Cases are `rag`, marked unreviewed. The answer and chunks go into `observation`, so the retriever metrics unlock as they do for Ragas imports. JSONL and CSV are both accepted, with chunks given as `|`-separated values in CSV.
### Review screens
- [x] The record slide-over switches on the dataset's task type:
  - **Document Q&A:** question, then the numbered chunks with the answer chunk(s) highlighted, then answerable and question type, then the reference answer.
  - **Extraction:** the input text beside a fields table showing each field's type and expected value. The document image waits for phase 6.
  - **Other task types:** the current generic view stays.
### Verify
- [x] Python tests: chunker, docx extraction, question mix, distractor assembly, citation parsing and scoring.
- [x] TS tests: draft normalization, chunk numbering in both renderers, production-log parsing.
- [x] Type check; full test suite against the baseline.
- [x] Browser: generate from a document with the mock runner, review a Q&A case, import a production-log file.

Out of scope: evaluating chunking or embeddings (spec), image or file inputs (phase 6).

## Review
- **Tests:**
  - Unit tests: 1,109 pass, with the same 13 pre-existing failures. New: Q&A draft mapping, chunk numbering, production-log parsing (JSON, CSV with quoted commas, JSONL, missing chunks), the import body reader, and the review views.
  - Python: 156 pass. New: chunker, `.docx` reading, question mix, distractor layout, live generation with a fake model, citation parsing, `citation_accuracy` scoring, and passages for `rag` cases.
  - Type check: 77 errors, one fewer than before. The shared import reader removed an old error in the dataset upload API.
- **Browser (org2 test admin, mock execution plane):**
  - Generating 10 questions from a document gave 6 lookup, 2 multi-hop and 2 unanswerable cases, each with 6 shuffled chunks.
  - The Q&A view highlights both chunks of a multi-hop case. An unanswerable case leaves out its source chunk and shows "Not answerable from these chunks".
  - The receipt dataset shows the document beside its fields, one line item per line.
  - A production-log CSV imported 2 cases that keep a comma inside a quoted chunk, and shows the production answer.
- **Behaviour changes:**
  - Chunks now reach models as `[1] …`, `[2] …` in the `{{context}}` slot and in the system message for `rag` cases. The old no-template format "Retrieved context 1:" is replaced.
  - Faithfulness for `rag` cases now judges against the chunks the model saw, where it used the gold passages before.
- **Production logs without a reference answer** get an empty `contains` expectation instead of the query. Before this fix, the query stood in for the reference and factual correctness would have scored answers against the question. Suggested metrics are now faithfulness and answer relevancy (checked through the API).
- **Fixed in passing:** importing a CSV of typed cases from the upload drawer sent `format: "csv"` with parsed rows, which the server rejected. The drawer now sends them as JSON.
- **Not covered:**
  - A scored benchmark run: no models are configured, so `citation_accuracy` is tested in Python but not on screen.
  - Live generation against a real model: tested with a fake model client only.
  - The console showed earlier 400/409 responses during the generation flow (409 is the "results not ready" poll). Every request on the saved datasets' pages returns 200.

---

# Phase 6: Document inputs and wizard cleanup

Spec: "Workspace as Model Selector — UX Spec", Rollout phase 6, and the "Extraction requirements" and "Quick Compare with attachments" sections.

**Today:**
- Cases, Quick Compares and every message path in both execution planes carry text only.
- File storage is local-only, and its download URLs are `file://`, which the execution plane cannot fetch.
- No model capability reaches the pickers except the derived "Vision" label.
- There is no workspace-level shortlist field.

The phase is large, so it ships in two parts. Each part works on its own.

## Part A: images in, end to end
### Storage
- [x] Images (PNG, JPEG, WebP, GIF) and PDF pages are allowed as case files.
- [x] Files get a download link for the execution plane that works in local dev:
  - a control-plane route serving the file behind a short-lived signed token (HMAC, expiry), in place of `file://`;
  - in production, the provider's own signed URL, the same way.
- [x] S3 provider (`FILE_STORAGE_PROVIDER=s3`): put, read, delete and presigned get, using the AWS SDK. Region, bucket and credentials come from the environment. (See open question 1.)
- [x] Retention: an organisation setting, "Keep uploaded files for N days", empty meaning forever. A daily cleanup deletes expired files, and the cases that used them keep their text. Edited where audit-log retention is edited today.
### Cases and runs
- [x] A case can hold `files: [{fileId, name, mimeType}]` next to its text. Users may add their own OCR text so text-only models can be tested too.
- [x] The run payload carries each case's files as download URLs, with the contract, Zod, Pydantic and TS mock updated.
- [x] The execution plane fetches each file once per run and sends it as an image part (`image_url` with a data URL) in the user message.
  - `RuntimeMessage.content` becomes text or a list of parts.
  - This covers the template path, the case-message path and the single-shot `chat_completion` path, for OpenAI-style and Anthropic adapters.
- [x] A run stops before it starts when an image case meets a model that can't take images. The error names the models.
### Models
- [x] The picker shows a "Reads images" badge. When the dataset or Quick Compare has images, models without image input are hidden, with a count and a "why".
- [x] "Reads images" comes from the model's input modalities, already ingested from OpenRouter.
### Task type and Quick Compare
- [x] New task type "Ask about an image": image, question and reference answer. Default metrics are factual correctness and answer relevancy.
- [x] Quick Compare takes one attached image or PDF page, with the question in the prompt. Only image-capable models are offered.
- [x] "Save as test case" on a Quick Compare creates, or appends to, an "Ask about an image" dataset, or an extraction dataset when one is picked. It saves the file, the prompt and the chosen output as the reference.
### Samples
- [x] Gallery samples: Receipt extraction, Invoice extraction and Image Q&A, beside Document Q&A.
  - The images are small generated documents bundled with the app.
  - The catalog stops requiring a benchmark scenario for every sample.
### Verify
- [x] Unit tests for: signed tokens; S3 provider (mocked client); case files in payloads; message parts (both adapters); the capability filter; the run check; save as test case; the samples.
- [x] Type check; full suite against the baseline.
- [x] Browser:
  - import the Receipt sample and open a case;
  - Quick Compare with a receipt image on the mock;
  - save it as a test case;
  - check that the picker hides models that can't read images.

## Part B: labelling and wizard cleanup
### Batch upload and labelling (extraction)
- [x] Batch upload of document images into an extraction dataset, up to 50 per batch.
- [x] A vision model (the organisation's platform model) pre-fills each case's fields from the field list, through the synthesis job path, so the mock covers it locally.
- [x] Labelling screen: the image on the left, pre-filled fields on the right, plus a "Mark reviewed" control and next/previous navigation.
  - Each case gets its own review flag (`reviewed`).
  - The dataset shows how many cases are reviewed.
  - A benchmark warns when it uses unreviewed cases.
### Benchmark wizard
- [x] Drop the Details step.
  - The wizard opens on Models.
  - The name defaults to "<workspace> benchmark <date>", and both name and description can be edited on the Run step.
  - The steps' guards and tests are updated.
- [x] Pre-select the shortlist: the models recorded as Quick Compare winners in this workspace; if none, the models from its latest Quick Compare. (See open question 2.)
- [x] Retire `WorkspaceFlowExplainer` (the "What is a scenario workspace?" card) and the Details step's helper line; the stage bar now carries that guidance.
### Verify
- [x] Unit tests for: batch pre-fill (mock), per-case review flag, the wizard steps, and shortlist pre-selection.
- [x] Browser:
  - batch-upload receipts;
  - label one case and mark it reviewed;
  - create a benchmark that opens on Models with the shortlist pre-selected. (Opens on Models: yes. Pre-selection: unit tests only; this org has no Quick Compares.)

## Part A review
- **Tests:**
  - Unit tests: 1,124 pass, with the same 13 pre-existing failures. One full run had a setup timeout in `feature-flags-for-plan`; the file passes alone and on a rerun.
  - Python: 163 pass.
  - Type check: 76 errors, two fewer than before. The two upload audit actions were missing from the audit action list.
- **Storage:**
  - Local files now get signed HTTP links served by `/api/files/<token>`, replacing `file://` links, which the execution plane could not fetch. This also fixes live document generation in local mode.
  - S3 provider, tested with a mocked client.
  - File names are cleaned before they become storage keys. The existing document upload accepted `../` in names.
- **Anthropic adapter:** multi-turn runs sent OpenAI-format requests to Anthropic's `/messages` endpoint, which Anthropic's API rejects. They now send native requests, so images reach Claude models.
- **Browser (org2 test admin):**
  - The gallery lists the three document samples.
  - Receipt extraction imports with its task type and fields, and a case shows the receipt image beside its expected fields.
  - A signed link serves the PNG, and a tampered link gets 403.
  - Quick Compare's attach control uploads and previews the image, and a renamed non-image file is refused.
- **Not covered:**
  - A run with images, a Quick Compare with an attachment, and "Save as test case" on screen. No models are configured, so none can run. Payloads, message parts (both adapters), run checks and case building are unit tested.
  - The retention purge (`purgeExpiredCaseFiles`) has no test.
  - S3 against a real bucket.
  - The benchmark wizard picks models before the dataset, so it can't hide models that can't read images. The run stops before charging, naming those models.

## Decisions (2026-11-30)
1. Build the S3 provider in Part A, adding `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`.
2. Pre-select the shortlist from Quick Compare winners, falling back to the latest Quick Compare's models. No new workspace field.
3. Deliver in two parts, checking in after Part A.

## Registry Sources UX review (2026-11-30)

- [x] Open the Sources tab and inspect the add form, import control, empty state, and review queue.
- [x] Verify the JSON upload contract, credential routing, and app seeding path for a provider preset catalog.
- [x] Prioritize workflow improvements and record verification limits.

**Review.** Put a schema-backed example and template next to Import JSON, with a validation preview before applying changes by slug. Lead with a seeded provider picker, save new sources inactive, and verify credentials and discovery before activation. Use the source list to surface the latest sync outcome and link to staged models. Load validated preset records from `config/provider-source-presets.json` through a versioned seed. Keep connection credentials and active source settings outside the preset catalog.

**Verification.** Reviewed the signed-in Sources page and adjacent Review queue. The live source list was empty, so populated row behavior was checked in code. No uploads or source changes were made on the running app. The three targeted test files passed all 17 tests with an ephemeral MongoDB where required.

## Registry Sources UX implementation (2026-11-30)

- [x] Seed a validated, credential-free provider preset catalog and expose it to Sources.
- [x] Add the import example and template, server-side preview, and explicit update selection.
- [x] Lead setup with presets, save inactive, verify the connection, and explain activation and routing.
- [x] Surface latest sync outcomes, actionable source states, and the review handoff.
- [x] Verify the changes with focused tests, type checks, and the local browser.

**Review.** The seven configured presets are served from records created by seed 024. OpenRouter, Anthropic, and Artificial Analysis are selectable. The four other presets explain what remains to verify. The guided importer previews changes by slug and checks revisions before applying explicitly selected updates. Connection checks verify credentials and catalog discovery. Activation checks the tested revision and explains the routing impact. Source rows show sync attempts, last successes, and pending review actions.

**Verification.** Applied seed 024 and migration 035 on the local development database. The production build and 69 focused tests passed. The signed-in browser showed the preset search, prefilled OpenRouter setup, and JSON example. Chrome's local file access blocked automated file selection. A local UI fixture verified preview, opt-in updates, row errors, and the activation flow. The repository-wide Astro check reports existing type errors.

## Registry Scoring tab sorting and help (2026-11-30)

- [x] Add bidirectional column sorting before pagination, preserving the default overall and category order.
- [x] Explain the scoring inputs, manual boost, category ranks, and how WiseStack uses them in a keyboard-accessible help disclosure.
- [x] Verify sort order across pages and filters, and check the help disclosure on the local page.

**Review.** Sorting uses the values shown in the table and keeps missing values last in either direction. The default leaderboard still opens by highest final score overall or best rank for a selected category. The help disclosure explains the scoring formula and its role in model shortlisting.

**Verification.** The production build and all 19 scoring tests passed. Chrome confirmed keyboard access to help, ascending and descending cost order across pages, page reset after sorting, and category rank reversal. The repository-wide Astro check reports existing errors outside the scoring changes.

## Part B review
- **Tests:**
  - Unit tests: 1,155 pass, with the same 13 pre-existing failures.
  - Python: 168 pass.
  - Type check: 76 errors, unchanged.
  - New tests cover:
    - pre-fill prompt, parsing, live runner with a fake model and the mock;
    - draft-to-case mapping;
    - the `reviewed` flag through validation and warnings;
    - labelling against a real Mongo;
    - the editing helpers;
    - the wizard steps, default name and shortlist pre-selection;
    - the retention purge (left untested in Part A).
- **How it works:**
  - "Add document images" on an extraction dataset uploads up to 50 images and starts a synthesis job in the new `from_images` mode. The organisation's synthesis model reads each image and fills in the fields. The cases are appended as a new version with `reviewed: false`.
  - The cases ask the dataset's own instruction when it has one. An image the model can't read still becomes a case, with empty fields.
  - "Label cases" edits the current version in place, as marking an import reviewed already does, so 50 labels don't make 50 versions. Every save is in the audit log with before and after values.
  - Unreviewed cases show a "To review" badge, a count on the dataset, and a warning on the benchmark Run step.
  - The wizard opens on Models. The name defaults to "<workspace> benchmark <date>", and name and description are edited on Run.
  - A new benchmark's shortlist starts from the workspace's Quick Compare winners, or else from its latest Quick Compare's models.
  - `WorkspaceFlowExplainer` is deleted.
- **Fixed along the way:**
  - The new route got case ids still percent-encoded from Astro. Synthesized ids contain ":", so it now decodes them.
  - The TS mock execution plane never said it was a mock, so synthesized cases were stamped "live". It now reports `scenario: "mock"`, as the Python plane does.
- **Browser (org2 test admin, mock execution plane):**
  - Uploaded 3 receipts: v2 has 9 cases, 3 marked "To review", and 9 credits were charged.
  - Labelled case 7 with the real values. It saved in place with line items as objects, the count dropped to 2, and the screen moved to case 8.
  - New benchmark: opens on Models with the default name, and the steps lock correctly. On Run the name and description are editable, renaming updates the page title, and the unreviewed warning shows. The test draft was discarded.
  - The Workspaces hub renders without the explainer.
- **Not covered:**
  - Pre-fill with a real vision model.
  - Shortlist pre-selection on screen: this org has no Quick Compares, so it is unit tested only.
  - Labelling lists of plain strings in the browser (unit tested).


# Phase 7: Pick a winner without a benchmark
Spec: "Decide can also start with no benchmark run: the user must write why, and the reason is stored on the decision and shown to approvers." A decision stores the model, the prompt version, and either the benchmark run or that reason.

## Today
- A decision exists only on a benchmark. `submitRecommendation` needs a completed benchmark and one of its tiers (`performance | budget | balanced`). Approval copies it to `benchmark.approvedModel`.
- About 32 files read `benchmark.approvedModel`, including Decide, Monitor, the stage bar, drift watch, reports, compliance, planning and the dashboard.
- Decide unlocks after the Shortlist stage. Its empty state only says "Run a benchmark".

## Decision (2026-11-30): option A, a decision-only benchmark
- **A. Decision-only benchmark (recommended).** A benchmark definition of a new kind, `"decision"`, with no dataset and no runs, holding the usual `recommendation` and `approvedModel`.
  - Approval, self-approval checks, decision history, webhooks, Monitor and reports work unchanged.
  - Benchmark lists, counts and the Benchmark stage's done check must leave this kind out.
- **B. Own `decisions` collection.** Every decision, with or without a benchmark, moves to one collection, and all ~32 readers change.
  - This is the cleaner model, but it is a large refactor with the most regression risk.

## Plan
### Data
- [x] `BenchmarkKind` gains `"decision"`.
- [x] `RecommendationTier` gains `"manual"`, labelled "Picked without a benchmark".
- [x] `BenchmarkRecommendation` and `BenchmarkApprovedModel` gain `noBenchmarkReason` (required for kind `"decision"`, at least 20 characters) and the source Quick Compare id.
- [x] Prompt version: the workspace's pinned prompt at proposal time, kept on approval as today.
### Service and API
- [x] `BenchmarkService.proposeWithoutBenchmark(workspaceId, { inferenceId, reason, quickCompareId? })`:
  - checks the model is in this workspace's shortlist (a Quick Compare winner or model) and in the catalog;
  - runs the cost guardrail with the model's catalog prices;
  - creates the decision-only benchmark with a proposed recommendation;
  - writes the audit entry and the "proposed" event.
- [x] Route: `POST /api/orgs/[orgId]/presets/[presetId]/decision-without-benchmark` with permission `benchmark.run`, the same as submitting a benchmark recommendation.
- [x] Review: the existing `review-recommendation` route works unchanged. Self-approval is still blocked.
- [x] Drift watch: allowed for price, deprecation and terms alerts. The functional re-check is off, because there's no dataset; the Monitor page says so.
- [x] Exclude kind `"decision"` from:
  - benchmark lists (Benchmark stage, manager, cards);
  - the checklist's "evaluate" step, so Benchmark shows as skipped rather than done;
  - dashboard benchmark counts.
### UI
- [x] Decide page: an "Approve without a benchmark" action, open once the shortlist exists.
  - Pick a model from the workspace's Quick Compare winners and shortlisted models.
  - A required "Why no benchmark?" box.
  - Submit for approval.
- [x] Approvers see the reason prominently:
  - the Decide "Waiting for approval" row;
  - the review screen;
  - decision history and the decision detail.
- [x] The approved row says "No benchmark: <reason>" in place of "View evidence", and links the Quick Compare.
- [x] Stage bar: Benchmark shows "skipped" when the approved decision had no benchmark.
### Verify
- [x] Unit tests:
  - the shortlist check and reason validation;
  - lists and checklist leaving the kind out;
  - the tier label;
  - the review flow on a decision-only benchmark (self-approval blocked);
  - drift watch with no functional re-check.
- [x] Browser, with two org2 test users (a proposer and an approver):
  - propose a Quick Compare winner without a benchmark;
  - approve it as the other user;
  - Monitor unlocks, Benchmark shows skipped, and history shows the reason.
  - Needs a Quick Compare in the workspace. With no runnable models, I'd record a winner on a mock-runner Quick Compare.

## Review
- **Tests:**
  - Unit tests: 1,165 pass, with the same 13 pre-existing failures.
  - Type check: 74 errors, two fewer than before. Decision history no longer assumes every decision has a dataset.
  - New tests:
    - candidate list and reason checks;
    - checklist and stage bar (Benchmark skipped, Monitor unlocked);
    - work list leaving out decision records;
    - a database-backed run of propose → self-approval blocked → approve → workspace list vs benchmark lists → decision history and detail.
- **How it works:**
  - "Approve without a benchmark" on Decide lists the models this workspace's finished Quick Compares ran, winners first, and requires a reason of at least 20 characters.
  - The server checks the model came from that Quick Compare, resolves it in the catalog, and runs the cost guardrail on the Quick Compare's cost projection. A guardrail warning asks for an override reason, as benchmark submissions do.
  - The record is a benchmark of kind `"decision"` with one `"manual"` recommendation, the pinned prompt version and `withoutBenchmark` (reason, Quick Compare, model name). Approval goes through the existing review route and keeps all three.
  - Only the workspace list (`includeRuns`) returns these records, because Decide, Monitor and the stage bar read it. Team, project, org and definition lists, the dashboard and the work list leave them out. Compliance posture still counts them.
  - Drift watch on these records records the functional re-check as off. Monitor explains that only price, deprecation and terms alerts apply.
  - Notifications link to Decide and read "…for <workspace>, without a benchmark".
- **Fixed along the way:** decision history called `datasetId.toString()` on every decision, which would crash on one with no dataset. It is now guarded.
- **Browser (mock Quick Compare, org2-user1 proposes, org2-admin1 approves):**
  - A reason that is too short is refused.
  - The proposer sees "someone else must approve". The approver sees the reason, the Quick Compare link and Approve/Reject.
  - After approval:
    - the stage bar reads Benchmark: skipped, Decide: done, with Monitor unlocked;
    - the approved row shows the reason, prompt v1 and "View Quick Compare";
    - Monitor's baseline links the Quick Compare;
    - history shows "Why no benchmark".
  - The sidebar listed the record as a benchmark until `listWorkspaceWorkItems` was fixed. It is now gone from the sidebar and the Benchmark stage.
- **Test data left in local dev:** the "Ticket summary check" mock Quick Compare (2 credits) and the approved GPT-5.4 decision in the Receipt extraction check workspace.
- **Not covered:**
  - Turning on drift watch for such a decision in the browser.
  - The cost guardrail path, which stays off locally.
  - Reject on screen; the existing review route is unit tested.


## Quick Compare and Benchmark creation drafts

- [x] Trace both creation paths and identify draft state currently lost on navigation.
- [x] Save and restore unfinished creation state by account, organization, and workspace. Clear the relevant draft after success or explicit discard.
- [x] Give Quick Compare a primary prompt-to-models action, a visible searchable catalog with optional filters, and a clearly placed selection and run action.
- [x] Verify navigation, reload, submission failure, draft isolation, and the Quick Compare layout at desktop and narrow widths.

### Review

- Both wizards restore in-progress setup in the same browser. Benchmark also restores local edits made before the server draft exists and continues to use server validation for existing drafts.
- Chrome verification on the supplied workspace URL covered Quick Compare prompt and model restoration, keyboard selection, filters, and the 390 px layout. Benchmark checks covered the first-step shortlist, unsaved dataset version, and run settings. Simulated submission failures preserved drafts and successful submissions cleared them.
- 24 targeted tests passed. Astro still reports the same 74 existing errors and produced no diagnostics for the files changed for this task.

## Quick Compare image input

- [x] Reproduce the picker and submission disagreement for both Grok 4.20 models using the local registry.
- [x] Use one offering-level image-input decision in the picker and attachment validation, retaining support for legacy Vision tags.
- [x] Verify both Grok records, reject text-only offerings, and run Quick Compare and registry regression coverage.

### Review

- The local registry and attachment validator now both recognize the two reported Grok offerings as image-capable. Chrome confirmed that the picker includes both models for an attachment. The mock execution test completed the comparison and rejected a text-only rerun before charging credits.
- All 50 focused tests passed. The full suite passed 1,174 tests and reproduced the same 13 failures on the unchanged branch. Astro reported the same 74 existing errors.

# Known gaps and pre-existing problems (2026-12-01)
Asked: fix the known gaps and the problems that predate this work, with tests.

## Plan
- [x] Diagnose and fix the 13 failing unit tests and the flaky `feature-flags-for-plan` setup.
- [x] Fix the type-check errors (74), treating each as a possible runtime bug.
- [x] Benchmark wizard: catch shortlisted models that can't read images once an image dataset is chosen.
- [x] Production environment variables: refuse renamed names at startup, and document the renames and file storage settings.
- [x] Full test run, type check, Python, contracts, browser checks.

## Review
- **Tests:**
  - Unit tests: 1,201 pass, 0 failures; two full runs in a row with no flaky hooks.
  - Type check: 0 errors (was 74).
  - Python: 171 pass.
  - `test:contracts` and `check:isolation` pass.
- **The 13 failures were all out-of-date tests:**
  - RBAC (×8): the expected permission list predated `benchmark.approve`.
  - Credits (×2): a run that fails the credit check is now marked failed, and a results-save failure is caught, refunded and marked failed instead of throwing.
  - Drift (×2): drift monitoring is now an opt-in release flag, so the tests turn it on for their organisation.
  - Cost guardrail (×1): `approveModel` became submit plus review by someone else.
- **Flaky setup:** each DB test file starts its own MongoMemoryServer. In a parallel run that exceeded the 10s default hook timeout, so `hookTimeout` is now 60s.
- **Real bugs behind type errors (each now tested where it matters):**
  - Renaming a dataset called a repository method that doesn't exist, so every rename returned 500. It now uses the scoped name check that create uses.
  - Team and project limits read stale per-plan maps keyed by old plan ids, so starter, growth and business orgs got `undefined`. Limits now come from billing (`effectiveLimitsForOrg`): plan defaults plus admin overrides.
  - Admin org creation accepted only old plan ids; it now uses `CUSTOMER_PLANS`.
  - The preset canonical-dataset route called a missing service method. Canonical datasets live on benchmarks now; the dead route is deleted and the preset doc updated.
  - The drift add-on enable route didn't check the session's user id before changing billing; it now checks first.
  - Plan usage was missing the monitored-benchmarks count.
  - Two audit actions (`benchmark.discard`, `provider.update`) were missing from the action list.
  - The rest were typing only: the outbound call type wrongly required `url`, Mongo collection generics, and test mocks.
- **Found during the browser check:**
  - A unique index from migration 032 limited each org to one benchmark definition or draft. Phase 7's decision record exposed it: new drafts got a 500.
  - Migration 036 replaces it with a partial index. It is applied to local dev, tested, and recorded in lessons.
- **Wizard:**
  - When the chosen dataset has image cases, the Run step names shortlisted models that can't read images, offers "Remove them", and blocks Submit until that's done.
  - Going back to Models hides those models.
  - Verified in the browser: pre-selection from the workspace's Quick Compare winner, the warning, removal, and the browser draft saving the change.
- **Environment variables:**
  - Both planes refuse to start while a renamed variable is set, and the message names the replacement: `…MODEL_MATCHER`/`…TRIALS` → `…QUICK_COMPARE`, `EVALUATION_*` → `BENCHMARK_*`, `EXEC_EVALUATION_*` → `EXEC_BENCHMARK_*`.
  - The old flag aliases were removed from the TS mock.
  - `docs/production-readiness.md` lists the renames and the file storage settings, including what `FILE_STORAGE_PUBLIC_URL` and `FILE_STORAGE_SIGNING_SECRET` fall back to.
  - The contracts checksum manifest was stale since Phase 1 and has been regenerated.
- **Not covered:**
  - Production itself: the env var renames still have to be made where the services are deployed, and the startup check now enforces it.
  - The wizard reads the first 100 cases to decide whether a dataset sends images; the server-side run check still covers larger datasets.


# PRD v3 Phase 0: release gate and foundations
Source: `docs/00-product/prd-v3-gap-review-and-rollout-plan.md` §3.3 Phase 0. Exit: CI green on both planes, a written staging checklist, docs that match the code.

## 1. Release gate
- [x] Web CI workflow (`.github/workflows/web.yml`) on push and pull request:
  - pnpm install with a pinned Node version;
  - `astro check`, `pnpm build`, `pnpm test:run`, `pnpm test:contracts` and `pnpm check:isolation`.
- [x] Playwright smoke job in CI:
  - MongoDB service, migrations, seeded test users, the built app and the TS mock execution plane;
  - runs the login and hydration spec only, since the rest need live data and providers.
- [x] Public health endpoints:
  - `GET /api/healthz`: liveness, with no auth and no detail beyond `ok`;
  - `GET /api/readyz`: pings MongoDB and returns 200 or 503, with no versions, hosts or tenant data.
  - Tests for both.
- [x] `docs/release/staging-acceptance.md`: a pass/fail checklist with owners, covering:
  - tenant and role boundaries;
  - dataset generation and commit;
  - live benchmark and Quick Compare runs;
  - provider failure and cancellation;
  - billing webhooks (if live billing is in scope);
  - audit events;
  - account deletion;
  - backup restore and rollback.
  - Link it from `production-readiness.md`.

## 2. Workspace owner
- [x] `ownerId` on workspaces (presets with `presetKind: "workspace"`). It defaults to the creator; migration 037 sets owner = creator.
- [x] Transfer ownership: `PUT /api/orgs/:orgId/presets/:presetId/owner`.
  - Allowed for the current owner or an org/team admin, and the new owner must be an active member with access to the workspace.
  - Audit-logged.
- [x] When a member is removed or deactivated, the workspaces they own move to the person removing them.
  - Audit-logged, and the new owner is notified in-app.
- [x] Show the owner on the workspace overview and settings, with a "Transfer ownership" control. Show it in the portfolio rows.

## 3. Notification recipients and preferences
- [x] Add a recipient resolver, replacing the fan-out to every org member. Each event names its recipients:

  | Event | Recipients |
  | --- | --- |
  | Decision proposed | Members who hold `benchmark.approve` for the workspace's team or org, plus the workspace owner; never the proposer |
  | Decision approved or rejected | The proposer and the workspace owner |
  | Drift alerts | The workspace owner and whoever turned drift watch on |
  | Benchmark lifecycle | Whoever started the run |
  | Ownership transferred | The new owner |

- [x] Per-user preferences:
  - a `notificationPreferences` collection (`userId`, `organizationId`, muted event types);
  - `GET` and `PUT /api/me/notification-preferences`;
  - a "Notifications" section on the profile settings page.
  - Mandatory events (decision proposed to an approver) can't be muted.
- [x] Webhooks are unchanged: they still receive every subscribed event.

## 4. One permission and flag inventory
- [x] Generate `docs/03-modules/rbac/permission-and-flag-inventory.md` from `rbac.schema.ts` and `system-config.schema.ts`. It covers every permission, the roles that hold it, every feature flag, its kind (plan or release) and its plan defaults.
- [x] Add a unit test that fails when the doc is out of date.
- [x] `pnpm db:seed` now runs the RBAC sync (seed 016) on every run, so a new permission needs no seed of its own; tested.

## 5. Docs and design
- [x] Reconcile `main-modules-summary.md` and `unimplemented-modules.md` with the code (compliance, notification, report and webhook are built), and record what's left per module.
- [x] Add a security design note for org provider credentials (UC-0.8). It covers KMS envelope encryption, per-job credentials with a TTL under 1 hour, rotation, redaction in logs and traces, and threat notes. Design only, so the review can start early.

## Out of scope / decide separately
- **Decisions collection.** The gap review recommends a dedicated decisions collection that merges baseline approval with decision approval. On 2026-11-30 you chose to keep decisions on benchmarks (Phase 7, option A). I'd leave that choice in place for Phase 0 and revisit it with UC-1.18 (the full approval workflow).

## Verify
- [x] Unit tests for the health endpoints, owner transfer and reassignment, the recipient resolver and preferences, the inventory doc check and the permission sync seed.
- [x] Full Vitest run, type check, Python, contracts, isolation, and the Playwright smoke run locally.
- [x] Browser:
  - transfer a workspace;
  - propose a decision and confirm only the approver and owner get it;
  - mute an event type.

## Review
- **Tests:**
  - Unit tests: 1,215 pass.
  - Type check: 0 errors.
  - Python: 171 pass.
  - Contracts and isolation checks pass.
  - New tests cover:
    - health probes;
    - ownership (fallback, candidates, who may transfer, invalid owners, reassignment on leaving, no move while still a member);
    - recipients (approvers by org and team, de-duplication, mutes versus mandatory, unread and mark-all-read);
    - decision recipients end to end;
    - the inventory doc check;
    - the RBAC sync.
- **Release gate:**
  - `.github/workflows/web.yml` runs the type check, build, unit tests, contracts and isolation, plus a Playwright smoke job.
  - The smoke job uses a MongoDB service, migrate, seed, the test-user fixtures, the built app and the TS mock. It runs the health probes, a seeded sign-in and the login hydration spec.
  - Rehearsed locally against a throwaway database: migrate, seed, start, ready and sign-in work. The workflow itself hasn't run on GitHub yet.
  - `.nvmrc` pins Node 24, and the workflow pins pnpm 10.33.0.
  - `/api/healthz` and `/api/readyz` bypass the middleware's database gate, so liveness answers even when MongoDB is down.
- **Workspace owner:**
  - `ownerId` defaults to the creator for new workspaces; migration 037 backfills existing ones (applied locally).
  - Transfer is allowed for the owner, an org admin, or a team admin of the workspace's team, to an active member who can see the workspace. It is audit-logged and notifies the new owner.
  - When someone leaves the org (deactivated or removed, with no active membership left), their workspaces go to whoever removed them.
  - The owner shows on the overview, in settings (with transfer) and in portfolio rows.
- **Notifications:**
  - The org-wide fan-out is replaced by per-event recipients (see `docs/03-modules/unimplemented-modules.md`). Per-user muting is per org, and requests to approve are mandatory for approvers.
  - **Found and fixed:** in-app notifications were stored but never shown. The header bell had nothing behind it, and there were no list or read routes. Added `/api/orgs/:orgId/notifications` (list, unread count, mark read) and a working bell.
- **Inventory:**
  - `docs/03-modules/rbac/permission-and-flag-inventory.md` is generated by `pnpm docs:inventory`, and a test fails when it is out of date.
  - The RBAC sync runs on every `db:seed`.
- **Docs:**
  - Staging acceptance checklist: `docs/release/staging-acceptance.md`.
  - Provider credentials security design: `docs/03-modules/provider-connections/security-design.md`.
  - Module status reconciled: compliance, notification, report and webhook are now "Partial", with what's left.
  - `production-readiness.md` links all of these.
- **Also fixed:** decision history looked up user names in a `user` collection; the auth collection is `users`, so "selected by" names never resolved.
- **Browser (org2):**
  - Admin transferred the workspace to org2-user1 in settings. User1's bell showed "You own a workspace", and the overview showed them as owner.
  - User1 muted "decision approved" in Settings, then proposed GPT-5.4 Mini without a benchmark. Only the admin (approver) got the request, not user1.
  - The admin approved, and user1 got nothing because of the mute.
- **Not covered:**
  - Playwright in a browser here: Chromium isn't installed on this machine. The health-probe smoke test passed; the browser tests run in CI.
  - The GitHub workflows themselves until the branch is pushed.
- **Local test data:**
  - The workspace is now owned by org2-user1.
  - A second approved no-benchmark decision (GPT-5.4 Mini) exists.
  - org2-user1 has "decision approved" muted.


# PRD v3 Phase 1: pilot-ready governance
Source: gap review §3.3 Phase 1 (PRD "Now"). Exit: a design partner can go from new workspace to approved decision and export a brief. Delivered in three parts, checking in after each.

## Part A: email, invites, audit
### Email
- [x] One mail sender (`lib/shared/email/send-email.ts`): Resend when `USE_REAL_EMAIL_SERVICE` is on, the console otherwise.
  - It returns `sent` or `failed` with a reason, instead of swallowing errors.
  - The from address comes from `EMAIL_FROM` (default stays the Resend test sender).
  - Invites and password emails use it.
### Invites (UC-0.10)
- [x] Each invite stores its delivery status: `sent`, `failed` (with reason) or `not_sent` (console mode), and `lastSentAt`.
- [x] `POST /api/orgs/:orgId/invites/:inviteId/resend`: issues a new token (old links stop working), resets the 7-day expiry, sends again, and is audit-logged.
- [x] The members page lists pending invites with status (sent, failed, expired, accepted), plus Resend and Revoke. A send failure shows there with its reason; it is not silent.
### Email notifications
- [x] Approval requests and decisions also go by email to the same recipients as in-app.
  - Per-user email muting sits beside the in-app setting.
  - Message bodies carry the title and a link only, never dataset content.
### Audit (UC-3.12)
- [x] `GET /api/orgs/:orgId/audit/export?format=csv|json&…filters`:
  - requires `audit.export`;
  - capped at 50,000 rows per export;
  - the export itself is audit-logged.
- [x] Add a workspace filter (entries whose resource is the workspace, or whose payload names it).
- [x] Redaction: before/after payloads in the list and the export mask secret-like keys (tokens, keys, passwords, secrets) and dataset content fields (`samples`, `input`, `expected`, `context`).
- [x] Retention floor and legal hold:
  - The Enterprise plan keeps audit entries at least 1 year, whatever the per-org override says.
  - A superadmin can put an org on legal hold, which stops audit purges until released.
  - Purges write a tombstone record (count and date range).
- [x] The Governance page's audit list gains the workspace filter and Export CSV/JSON buttons.

### Part A review
- **Tests:**
  - Unit tests: 1,229 pass.
  - Type check: 0 errors.
  - Contracts and isolation checks pass.
  - New tests cover:
    - the email sender (console mode, missing key, sent, refused, outage);
    - invite delivery, resend and seat counting;
    - decision emails (email mutes are separate from in-app, mandatory deliveries, no email for other events);
    - audit redaction and formula-safe CSV;
    - the workspace filter;
    - the Enterprise floor;
    - purge with legal hold and tombstones.
- **Email:**
  - `sendEmail` reports `sent`, `not_sent` (local console mode) or `failed` with a reason.
  - The from address is `EMAIL_FROM`.
  - Invite and password emails use it. Local mode still prints the link to the console.
- **Invites:**
  - Each invite records its delivery status.
  - Resend issues a new token and a 7-day expiry, and is audit-logged (`invite.resend`). Revoke now logs `invite.revoke` instead of `member.remove`.
  - The members page shows the status (with the failure reason) and a Resend button.
- **Email notifications:** decision proposed, approved and rejected go by email to the in-app recipients. Members mute email separately in Settings → Profile. Messages carry the sentence shown in the app and a link.
- **Audit:**
  - `/audit/export?format=csv|json` (capped at 50,000 rows) is audit-logged.
  - Workspace filter added.
  - Secrets and dataset content are masked in the list and the export, and CSV cells can't run as spreadsheet formulas.
  - The Governance page has the workspace filter and Export CSV/JSON buttons.
- **Retention:**
  - **Found and fixed:** audit retention was configured and shown but never enforced; nothing deleted old entries. The maintenance worker now purges each org's expired entries and leaves an `audit.purge` tombstone.
  - Enterprise keeps at least 52 weeks.
  - A superadmin can set a legal hold (with a reason) on the tenant page, which stops purges and is audit-logged.
- **Also fixed:**
  - **Seat limit:** it counted membership records, so a person with an org and a team membership used two seats, and deactivated members still counted. It now counts distinct active people plus pending invites, using the billing limits helper.
  - **Audit export permission:** the PRD gives org admins audit export, but only superadmins held `audit.export`. Org admins now have it; the inventory is regenerated and the role is synced locally by `db:seed`.
- **Browser (org2 admin):**
  - An invite whose email had failed showed "Email failed" with the provider's reason. Resend gave it a new link and expiry, and the status became "Share the link" (email is off locally).
  - The Governance audit list filtered to the workspace (18 entries). Export CSV followed the filter: 18 rows, with no secrets. The export itself appears in the log.
- **Not covered:**
  - A real Resend delivery: email is off locally.
  - Creating an invite in the browser: org1 and org2 are both at their stored 3-seat limit. The test inserted a pending invite, which I revoked afterwards.
  - Legal hold in the tenant UI: needs a superadmin session. Covered by service tests.

## Part B: approval workflow, comments, decision brief
### Approval (UC-1.18), building on decisions stored on benchmark records (Phase 7 choice A)
- [x] New statuses:
  - "changes requested": the reviewer sends it back with a note, and the proposer edits the reason and resubmits;
  - "withdrawn": the proposer takes it back.
  - Proposed, approved and rejected stay as they are. There is no separate "draft" for decisions: picking a tier or "approve without a benchmark" submits straight away, as today.
- [x] Org approval settings (Settings → Governance):
  - who may approve (roles holding `benchmark.approve`, or named members);
  - whether self-approval is allowed (default no, as today);
  - whether approval is required (default yes). If not required, a proposal by someone with approval rights is approved straight away and logged as self-approved.
- [x] Decision history shows each state change with actor, time and note.
- [x] Existing permissions stay: submit = `benchmark.run`, approve = `benchmark.approve`. The inventory notes that these stand in for `decision.submit|approve`.
### Comments (UC-1.19, minimal)
- [x] Threaded comments on a decision, from the Decide page and the benchmark results approval panel:
  - post, reply, resolve and reopen;
  - edit and delete keep their history;
  - @mention workspace members, which notifies them (in-app and email).
- [x] Unresolved comments show on the approval panel; approvers see the count before approving.
- [x] Permissions: reading needs `benchmark.read`; writing needs `benchmark.run` or `benchmark.approve`. Viewers read only.
### Decision brief (UC-1.20)
- [x] `GET /api/orgs/:orgId/decisions/:benchmarkId/brief?format=md|json`, built from stored records with a generated-at stamp. It covers:
  - the scenario and pinned prompt version;
  - candidates;
  - the dataset (size, task type, reviewed share, PII status from Part C);
  - the method and metric results, or "No benchmark" with the reason;
  - the recommendation and selected model;
  - proposer, approver(s) and timestamps;
  - open comments;
  - drift status.
- [x] Requires `benchmark.export`, and is audit-logged. A "Download brief" button on Decide and the decision detail.
- [x] PDF is deferred (see Out of scope).

### Part B review
**Approval workflow**
- Two new states: `changes_requested` and `withdrawn`.
  - An approver can send a proposal back with a required note. The proposer edits the reason and resubmits. For a decision without a benchmark, the edited reason is also the written case for skipping it.
  - The proposer can withdraw a proposal that is still open.
  - Every move is appended to `recommendation.history` (status, actor, time, note).
  - Every move has its own audit action: `…request_changes`, `…resubmit` and `…withdraw`.
- Approval settings live at `organizations.settings.governance.approval`:
  - approver mode: roles, or named members, who must still hold `benchmark.approve`;
  - allow self-approval;
  - require approval.
- When approval isn't required, a proposal from an approver is approved on submission, and audited with `selfApproved: true`. Anyone else's proposal still waits.
- Notifications:
  - A proposal and a resubmission go to the approvers named by the settings.
  - Changes requested goes to the proposer and owner; it is emailed.
  - A withdrawal goes to the approvers; it is in-app only and can be muted.
- New routes:
  - `POST …/benchmarks/:id/recommendation` for resubmit and withdraw (needs `benchmark.run`);
  - `GET/PUT …/decisions/approval-settings` (PUT needs `org.manage`).
- The review route accepts `request_changes` and returns `canResubmit` and `canWithdraw`.

**History**
- The decision timeline is built from the stored history and shows the actor and note on every step, including "Resubmitted for approval".
- When that history exists, the audit-trail copies of submit, approve and reject are no longer shown twice. Older decisions still use the audit trail.
- The cost-guardrail test now expects `decision.proposed` and `decision.approved`.

**Comments**
- Stored in `decisionComments`, indexed by migration 038.
- Threads are one level deep: a reply to a reply joins the same thread. A reply to a resolved thread reopens it.
- Edits keep earlier versions, which can be viewed under "edited". Deleting leaves a "Comment deleted" placeholder.
- Mentions:
  - Only active org members can be mentioned, never the author.
  - Mentions notify in-app and by email (`decision.comment.mentioned`).
  - An edit notifies only the people newly mentioned.
- Each action is audited as `decision.comment`. The body is not copied into the log.
- The approval panel shows a "Discussion · N unresolved" toggle. The decision detail shows the full thread.

**Brief**
- `GET …/decisions/:id/brief?format=md|json` is built only from stored records. It needs `benchmark.export` and is audited as `decision.brief_export`.
- The brief covers:
  - status, model and tier;
  - prompt version and drift watch;
  - proposer and reviewer with times;
  - reason and reviewer note;
  - evidence: dataset and version, candidates, ranked metric results and the recommendation tiers, or "No benchmark" with the reason;
  - the full history with notes;
  - open discussion.
- "Download brief" appears on approved models on Decide and on the decision detail, for people with `benchmark.export`.

**Permissions**
- The descriptions of `benchmark.run`, `read`, `export` and `approve` now say what each permission does for decisions.
- The inventory has been regenerated.

**Fixed along the way**
- The decision detail crashed for any decision picked without a benchmark, because it read `config.temperature` on a record with no config. This dates from Phase 7. It now shows an "Evidence: no benchmark was run" card.
- `DecisionHistory` declared `canExportBrief` but didn't take it from props. That crashed the detail view, and `astro check` didn't catch it (see lessons).

**Verified**
- Tests:
  - Vitest: 1,235 passing, 6 of them new, covering the workflow, the settings, comments and the brief.
  - `astro check`: 0 errors.
  - Contracts and isolation checks pass.
  - Migration 038 and the role sync have been applied locally.
- Browser, in org 2:
  - The member proposed GPT-5.4 Mini without a benchmark and @mentioned the admin; mention suggestions leave out the author.
  - The admin saw the mention and proposal notifications and the approval settings.
  - Request changes refused an empty note. The admin requested changes and resolved the thread.
  - The member saw the changes-requested panel, with the reason pre-filled, and resubmitted.
  - The detail timeline shows each step by name with its note.
  - The brief downloads as Markdown and JSON; `format=pdf` returns 400; two exports were audited.

**Not done**
- ~~The brief doesn't yet include dataset size, task type, reviewed share or PII status.~~ Added in Part C.
- The local test decision (GPT-5.4 Mini, "Part B check") is left awaiting approval in org 2.

## Part C: PII scan (UC-1.22 v1)
- [x] The scan runs in the control plane at dataset version creation: upload, sample copy and synthesis commit.
  - Detectors: email, phone, payment card (Luhn), US SSN, IBAN, IP address, API-key-like secrets, and person names after "Name:"/"Patient:" style labels.
  - Findings record type, case id, field and count, never the matched values.
- [x] Pasted synthesis contexts are scanned before generation starts. Findings warn, or block when org policy requires a clean scan.
- [x] Dataset actions: mask (a new version with `[EMAIL]`-style tokens), exclude affected cases (new version), or acknowledge with a justification. All are audit-logged.
- [x] Scan status shows on the dataset and the brief: not scanned, clean, findings, masked or acknowledged.
- [x] Org policy setting "Require a clean PII scan before benchmarks". When on, runs on a dataset with open findings are refused before credits are charged.

## Part C review

**What was built**
- `pii-scan.ts` has rule-based detectors for secrets, email, card (Luhn), IBAN (mod-97), US SSN, phone (9–15 digits, not inside longer digit runs), IP and labelled names.
  - Findings keep type, case id, field and count, never the matched text. At most 500 rows are stored, with `truncated` set when there are more.
- Every new version is scanned in `GoldenDatasetService.computeMetadata`. That covers upload, sample copy, synthesis commit and appended samples.
  - The status is mirrored on the dataset's version list as `piiStatus`.
  - `labelCase` rescans and keeps an acknowledgement unless new types or counts appear.
  - Versions stored before scanning existed are scanned the first time they are asked about.
- Actions, all audit-logged (`dataset.pii_mask`, `dataset.pii_exclude`, `dataset.pii_acknowledge`):
  - mask makes a new version with tokens, marked "masked";
  - exclude makes a new version without the affected cases, and refuses if that would leave the dataset empty;
  - acknowledge needs a reason of at least 20 characters.
  - The API is `GET/POST /api/orgs/:orgId/datasets/:datasetId/pii`. Reading needs `dataset.read`; actions need `dataset.update`.
- Org policy lives at `settings.governance.pii.requireCleanScan` and is edited on Settings → Governance (needs `org.manage`, audited as `org.pii_policy_update`).
  - When it is on, `runBenchmark` refuses a version with open findings before credits are deducted.
  - Synthesis from pasted contexts is refused when the text holds personal data. With the policy off, the job stores `contextPii` and the intake shows a warning.
- The decision brief gains `evidence.datasetDetails`: cases, task type, share reviewed by a person, PII status (`not_scanned` when absent) and totals. This is also in the Markdown export.

**Verified**
- Tests:
  - `pii-scan.test.ts` (14 tests on detectors, including look-alikes such as order numbers, invalid cards and versions);
  - `pii-workflow.test.ts` (7 DB tests: scan on create, mask, exclude, acknowledge and rescan, lazy scan, run refused before credits and then allowed after acknowledgement, synthesis warning and then refusal).
- Full Vitest passes, `astro check` reports 0 errors, and contracts and isolation pass.
- Browser (org 2):
  - A dataset with fake PII showed "Personal data found" in the list.
  - The panel listed case, field and type without values.
  - The member saw no actions.
  - As admin, masking made v2, shown as "Masked", with records reading `[NAME]`, `[EMAIL]` and `[CARD]`.
  - The governance toggle saved on and off ("Saved"; the API confirmed both states). It was left off.
- Refusing a run under the policy was checked in DB tests, not in the browser.

**Left behind locally**
- Dataset "Part C PII check" in org 2 (v1 with fake PII, v2 masked).

## Out of scope / later
- PDF briefs, and a full decisions collection merging baseline approval (revisit if Part B shows the benchmark record can't carry it).
- NER-based name detection in the execution plane, and scanning images.
- Slack/Teams channels (Phase 2).
- UC-1.15 "What next" is already done (next-step button and checklist with skipped states).

## Verify (each part)
- [x] Unit and DB tests for the new services and routes, full Vitest, type check, Python where touched.
- [x] Browser:
  - Part A: resend a failed invite, export audit CSV;
  - Part B: request changes, then resubmit, comment with a mention, approve, download the brief;
  - Part C: upload a dataset with PII, mask it, run with the policy on and off.

# Benchmark flow: one wizard, with the old wizard's scenarios (2026-12-02)

## Why
There are two benchmark wizards:
- `BenchmarkWizard.svelte`, used only by `/app/collections/:id/evaluate`;
- `BenchmarkCreationWizard.svelte`, used by `/app/workspaces/:id/benchmark/new`.

Benchmarks from the collection page have no workspace (`presetId`). That means no pinned prompt, no Decide or approvals, and they appear in no workspace list.

The old wizard is easier to follow, mainly because of how it presents things:
- scenario cards with a preview of the required dataset and metrics;
- plain-language run settings;
- "Load from a collection";
- an estimate that is always visible.

**Goal:** keep the workspace wizard as the only engine, bring over those four ideas, then retire the old wizard.

## Facts checked
- Workspaces (`PresetDocument`) have no `scenarioId`. Benchmarks have an optional `scenarioId`, which the new wizard never sets.
- Scenarios come from `GET /api/orgs/:orgId/benchmark-scenarios`. Each has `title`, `category`, `description`, `evalMetrics`, `goldenDatasetRequirements` and `typicalUseCases`.
- **The old `runMode` (full or sample) and `benchmarkPreset` (performance, cost or balanced) are stored but never read during a run.** Only the drift watch copies them. In the old wizard they are cosmetic.
- OpenRouter router models report `-1` per token. The list shows this as "$-1000.0000 / 1K", and the default "Largest context" sort puts these models first.

## Decisions to confirm before building
1. **Scenario level:** a workspace has one scenario, chosen when the workspace is created and changeable in its settings. Each benchmark copies it into `benchmark.scenarioId`. *Recommended. The other option is to ask for a scenario on every benchmark.*
2. **What the simple run settings do:** they need real effects, not stored labels. Proposal:
   - "Quick check" runs the first 20 cases. "Full run" runs all of them.
   - Presets fill the Advanced fields:
     - **Balanced:** 1 repetition, provider default temperature;
     - **Consistency:** 3 repetitions, temperature 0;
     - **Lowest cost:** 1 repetition, with a max-cost cap at the estimate.
   - Editing an Advanced field changes the preset label to "Custom".
   - Old `benchmarkPreset` values stay readable. The new field is `runProfile`.
3. **The collection's Benchmark button:** open a "Choose a workspace" dialog listing your workspaces, with "New workspace" as an option, then go to that workspace's new-benchmark page with `?collectionId=`.

## Plan

### 1. Scenario on the workspace
- [x] Add `scenarioId?: ObjectId` to `PresetDocument`, `CreatePresetInput` and `UpdatePresetInput`. Validate it against the scenario catalog in the preset service.
- [x] Workspace create and update APIs accept and return `scenarioId`. Add it to the find `Workspace` type.
- [x] New shared component `ScenarioCardGrid.svelte`, taken from the old wizard's step 1:
  - search box, category label, one-line description;
  - selected state;
  - a "Blank: no scenario" card first.
- [x] Page `/app/workspaces/new` (`WorkspaceCreateForm.svelte`):
  - layout: title and description, then the scenario cards, then sharing;
  - selecting a scenario fills an empty title;
  - ~~after creation, the workspace home suggests a first step.~~ Not done (see review).
- [x] Workspace settings: change the scenario. Existing benchmarks keep the scenario they recorded.

### 2. A scenario panel on every wizard step
- [x] New `BenchmarkSummaryRail.svelte`. It replaces the "Selected" panel, which only appears on the Models step, and shows:
  - the scenario: title, required dataset and suggested metrics, or "No scenario · Set one" linking to settings;
  - the models picked so far, removable;
  - the dataset and version once chosen;
  - an estimated credit cost, shown on all steps (`estimateBenchmarkCredits`).
- [x] The new draft copies `scenarioId` from the workspace (`createDraftBenchmark`).

### 3. Models step
- [x] Add "Load from a collection", ported from the old wizard (`listModelCollections` / `fetchCollectionEvalModels`). It adds to the shortlist and never replaces it silently.
  - `?collectionId=` loads that collection when a new draft opens, and says so: "Added 4 models from collection X".
  - Collection models that aren't in the catalog are listed as skipped.
- [x] Selected models are pinned at the top of the list.
- [x] Prices: a negative or missing price displays as "Varies (router)". Default sort becomes "Recommended": shortlist first, then models with known prices. Routers can still be found by searching.
- [ ] When the scenario has a category, use it as the starting category filter. The person can clear it.

### 4. Dataset step
- [x] Datasets that fit the scenario (same task type or source scenario) come first, under the heading "Fits <scenario>". Everything else is under "Other datasets".
- [x] Show `goldenDatasetRequirements` above the list as "What a good dataset looks like".
- [x] When nothing fits, the empty state offers the scenario's sample template and Generate.

### 5. Run step
- [x] Order on the page:
  1. name and description;
  2. run size ("Quick check (20 cases)" or "Full run (N cases)");
  3. profile (Balanced, Consistency or Lowest cost);
  4. metrics;
  5. Advanced.
- [x] Metrics: preselect where the scenario's `evalMetrics` and the dataset's suggested metrics overlap. Fall back to the dataset's suggestions.
- [x] Advanced (the 9 controls in `BenchmarkRunConfig`) starts collapsed, with a one-line summary of non-default values.
- [x] Server:
  - store `runProfile`;
  - the run size limits cases when the run starts (`runBenchmark` / payload); ~~shown on run results~~ not done (see review);
  - charge credits on the cases actually run.
- [x] A sticky footer on every step: Back, estimate, then Continue or Submit.
- [x] "Discard draft" becomes a secondary text button inside the footer menu, still with a confirm step.
- [x] The page title reads "New benchmark" until the person names it. The auto-generated name stays the default value in the input.

### 6. Retire the old wizard
- [x] Model Collections "Benchmark" opens a workspace picker dialog (new workspace allowed), then goes to `/app/workspaces/:ws/benchmark/new?collectionId=…`.
- [x] `/app/collections/:id/evaluate` redirects to the collection with the picker open.
- [x] Delete `BenchmarkWizard.svelte` and `CollectionEvaluatePage.svelte`. Remove `?presetId=` journey-embed code that nothing else uses.
- [x] Update the docs: model-collections spec, module context, main-modules summary.
- [x] Benchmarks created by the old wizard without a workspace still open at `/app/benchmarks/:id`. No migration.

## Verify
- [x] Unit tests:
  - scenario validation on workspace create and update;
  - run size limiting cases and credits;
  - profile → config mapping;
  - price formatting for negative and missing values;
  - collection prefill skipping unknown models.
- [x] Full Vitest, `astro check`, contracts and isolation checks.
- [x] Browser (org 2 test admin):
  - create a workspace from a scenario card;
  - the new benchmark shows the scenario panel;
  - load a collection;
  - fitting datasets listed first;
  - a quick check runs 20 cases and is charged for 20;
  - Advanced is collapsed and switches to "Custom" when edited;
  - collection Benchmark → workspace picker → prefilled wizard;
  - the old URL redirects;
  - a dark-mode pass.
- [x] Clean up local test data afterwards.

## Out of scope
- Moving decisions off benchmark records.
- Changing the Quick Compare flow.
- Migrating old benchmarks that have no workspace.

## Review
**What changed**
- Workspaces store `scenarioId`:
  - validated against the scenario catalog on create and update;
  - cleared with `null`;
  - edits need the same governance check as the name.
- New benchmarks take the workspace's scenario in `BenchmarkService.createBenchmark`, unless one is given.
- "Create workspace" shows the old wizard's scenario cards: search, Blank, a preview of the dataset and metrics, and the title filled from the card. Workspace settings has a scenario select.
- Wizard:
  - a summary panel on the Dataset and Run steps showing scenario, models, dataset and estimate;
  - a scenario strip on Models;
  - a sticky footer with Back, Discard draft (now a quiet link), counts and estimate, and Continue or Submit;
  - the page title stays "New benchmark" until the person names it.
- Models:
  - router prices show "Price varies (router)" instead of "$-1000.0000";
  - a new default sort, "Recommended": chosen models first, unknown prices last (also in Quick Compare's editor and `CandidateModelList`);
  - `?collectionId=` adds a collection's models to a new benchmark, reports skipped ones, and replaces the Quick Compare preselect.
- Dataset:
  - "What a good dataset looks like" from the scenario;
  - "Fits <scenario>" (same sample or the task type the category implies) above "Other datasets";
  - when nothing fits, links to the scenario's sample or to Generate.
- Run:
  - run size (Quick check = first 20 cases, or Full run) and profile (Balanced or Consistency) come before metrics;
  - Advanced is collapsed and shows a summary of non-default values;
  - editing repetitions or temperature shows "Custom";
  - starting metrics are those the scenario and the dataset share, otherwise the dataset's.
- Server: `config.caseLimit` and `config.runProfile` are stored on defaults and runs. `runBenchmark` sends only the first N cases, so result indexes stay aligned. Credit estimates and charges count only those cases.
- Collections:
  - "Benchmark" opens a workspace picker, with "New workspace" continuing to the new benchmark;
  - it shows only with `benchmark.run` and benchmarks enabled, which the old page didn't check;
  - `/app/collections/:id/evaluate` redirects to the picker.
- Removed:
  - `BenchmarkWizard.svelte` and `CollectionEvaluatePage.svelte`;
  - the now-orphaned `JourneySelectionsSummary.svelte` and `journey-selections.ts`.
  - Docs updated: the collections spec, module context, main-modules summary, and a stale note in `trace/design.md`.

**Changed from the plan**
- **No "Lowest cost" profile.** Its cost cap "at the estimate" needs a credits-to-USD rate, and the code has none. Quick check is the cheap option instead. The profiles are Balanced and Consistency.
- The Models step keeps the shortlist editor's own "Selected" panel rather than the new summary panel, since that editor is shared with Quick Compare. The summary panel is on Dataset and Run.
- The collection picker already existed in the shortlist editor ("Collections" tab), so only the `?collectionId=` start was new.

**Verified**
- Tests:
  - `astro check`: 0 errors, 0 warnings;
  - Vitest: 1,274 tests pass, 16 of them new (`run-profile.test.ts`, `scenario-fit.test.ts`, `benchmark-quick-check.test.ts` with Mongo);
  - contracts and isolation checks pass.
- Browser (org 2 admin):
  - workspace created from the Document Q&A card stored `DOC_QA`;
  - the new benchmark showed the scenario strip and Recommended sort (routers no longer first);
  - the draft stored `scenarioId: DOC_QA`;
  - Q&A datasets were listed under "Fits Document Q&A" and the others under "Other datasets";
  - Quick check was disabled with a reason for a 10-case dataset;
  - Consistency raised the estimate from ~30 to ~90;
  - repetitions set to 2 showed Custom;
  - the old `/evaluate` URL opened the picker, and choosing a workspace added 3 collection models;
  - dark mode checked on the Models step;
  - settings scenario select loads.
  - All test data (workspace, collection, drafts) was removed afterwards.

**Not done or not verified**
- A real Quick check run in the browser: no org 2 dataset has more than 20 cases, and a run calls providers. The estimate and charge are covered by the Mongo test. Sending only the first 20 cases in `runBenchmark` is covered only by the `limitCases` unit test, not end to end.
- Run results don't yet say "Quick check: 20 of N cases".
- No "first step" prompt on the workspace home after creation. The scenario category isn't used as a starting model filter.
- Scenario metric names (groundedness, relevance) seldom match dataset metric ids (faithfulness, answer_relevancy), so the shared-metric preselect usually falls back to the dataset's suggestions. Mapping aliases would fix it.
- Drift re-checks of a Quick-check baseline reuse its 20-case limit, which keeps them comparable. Worth confirming that's wanted.


## Follow-up (2026-12-02): one scenario catalog, covering embeddings, image, video and speech
- [x] Link every scenario to its model-step task (`discovery: { categoryId, taskId }`). The Models step starts filtered on it, and you can clear the filter.
- [x] Add 15 scenarios so every model-step category is covered:
  - Search & RAG: Embeddings & Semantic Search, Search Reranking
  - Chat & Text: Chat Assistant, Content Writing, Translation
  - Classification & Extraction: Structured Data Extraction
  - Documents: Document & Receipt Extraction
  - Image & Video: Image Understanding, Image Generation, Video Understanding, Video Generation
  - Speech & Audio: Speech Transcription, Voice Generation, Speech Translation
  - Safety & Privacy: Prompt Injection Guardrails
- [x] `runsSupported: false` labels scenarios the benchmark runner can't call yet ("Shortlist only" on the card, a note in the preview and on the Models step). The runner only sends text and images through chat completions.
- [x] `datasetTaskTypes` lets the document and image scenarios fit the bundled receipt, invoice and image Q&A samples.
- [x] Five new 12-case curated samples: Chat Assistant, Content Writing, Translation, Structured Data Extraction, Prompt Injection Guardrails.
- [x] `pnpm db:seed` now re-syncs the catalog every time, as it already does for roles.
- [x] Compact cards: smaller padding, text-xs descriptions, three per row, and a category filter beside search.

**Verified:**
- `astro check`: 0 errors.
- Vitest: 1,278 tests pass. New tests check that every scenario links to a real category and task, that every category is covered, that dataset task types are valid, and fit by task type. The sample-catalog test checks the 5 new samples.
- Browser at 1440 wide: the Audio filter shows 3 cards. The Speech Transcription preview shows the "can't run yet" note. An Embeddings workspace's new benchmark opens on "Search & RAG › Embeddings (38)" with Cohere Embed models. The temporary workspace was deleted.

**Not done:** benchmark runs for embeddings, reranking, speech, video and media generation. The runner needs an embeddings call, audio input, video input and media scoring.

# Benchmark runs for embedding models (2026-12-02)
Goal: an embeddings benchmark runs end to end, starting with EMBEDDINGS_SEARCH. Audio and video get a plan only.

Design:
- New case kind `retrieval`:
  - `input: { query }`
  - `context: { corpus: [{ id, text }] }` (the candidates for this query)
  - `expected: { type: "equals", value: { relevant_ids: [...] } }`
  - The corpus lives in the case, so the dataset storage, import and UI need no new dataset-level field. The runner embeds each document text once per model and reuses it across cases.
- The runner calls `embed()` instead of chat for `retrieval` cases:
  - live: `POST {base}/embeddings` with the chat path's keys, headers and transport;
  - mock: a deterministic bag-of-words vector, so tests need no network.
  - A chat-only model fails on these cases with a clear permanent error.
- Ranking is cosine similarity. `actual_output` is the ranked ids. `evaluator_evidence` holds the ranked ids, the relevant ids and the rank of the first hit.
- Deterministic metrics, applicable only to `retrieval`: `recall_at_5`, `mrr`, `ndcg_at_5` (binary relevance).

Steps:
- [x] Execution plane: `retrieval` kind in `dataset_normalizer.py`; `embed()` on both inference clients; a runtime branch with a vector cache; metrics in `BenchmarkEngine`; ranking prefers `ndcg_at_5`.
- [x] Control plane: the case kind, a `retrieval` dataset family (with its metric pack and task type "Search / retrieval"), metric definitions, aliases (`recall_at_k`, `ndcg`) and import validation.
- [x] Sample `EMBEDDINGS_SEARCH.json` (12 cases); drop `runsSupported: false` from EMBEDDINGS_SEARCH.
- [x] Tests: normalizer, engine metrics, provider embed (stubbed transport), runtime with mock client, control-plane sample and parse tests.
- [x] Verify: pytest, vitest, astro check, and a mock-mode run in the browser.
- [x] Write the audio and video plan.

**Review**
- Built as designed. Two things changed on the way:
  - The runtime embeds a query outside the per-model corpus lock, so cases still run in parallel. Only new corpus texts are embedded under the lock.
  - The mock embedder's noise was lowered (±0.15), so mock runs behave like a decent embedding model. The curated sample scores about Recall@5 0.92, MRR 0.61, nDCG@5 0.68.
- Found and fixed:
  - **Seed sync:** the scenario sync used `$set`, which can't remove a field dropped from the catalog, so `runsSupported: false` stayed in the database. It now replaces each document and keeps `createdAt`.
  - **Results page crash (already on main, from f587e19):** `linkedPresetId` was read before it was declared in `BenchmarkResultsDashboard.svelte`. Every completed run's results page threw `ReferenceError`. Fixed by moving the declaration up.
  - **Shared kind list:** `GoldenImportPanel` and `SynthesisReviewTable` had their own case-kind lists. Both now use `GOLDEN_DATASET_CASE_KINDS`.
- **Verified:**
  - pytest: 179 pass, including the scoring maths, normalizer rules, a stubbed `/embeddings` call, a runtime run that embeds the shared corpus once per model, and an HTTP run of the real `EMBEDDINGS_SEARCH.json` through `/evals/run`.
  - Vitest: 1,283 pass. `astro check`: 0 errors. Lint is clean in the touched Python files.
  - Browser: an Embeddings workspace opens on embedding models with no "can't run" note. The sample imported via "Start from its sample" and is listed under Fits. The Run step preselects Recall@5, MRR and nDCG@5. A 24-execution run completed, and the results and Records pages render.
- **Not verified:**
  - A live call to a real embeddings endpoint. It needs a provider key and spends money; the request and response shape are covered by the stubbed-transport test.
  - The local control plane uses the Node mock execution plane with a canned scenario, so the browser run's scores were placeholders. The real scoring is proven in the Python tests.
- **Left in the local dev database:** the completed benchmark "Embeddings check (temp) benchmark" and its sample dataset. The app won't delete a benchmark with run history, or a dataset it uses.


## Next: audio and video benchmark runs (plan only, not started)
These scenarios stay "Shortlist only" until each step lands. Order by demand and how much of the runner it reuses.

**1. Speech transcription (SPEECH_TO_TEXT)**
- Case: `kind: "transcription"`.
  - `files: [{ audio clip }]`, reusing case files: upload, storage and signed URLs already handle images and PDFs; add audio MIME types (wav, mp3, m4a, webm) and a size cap.
  - `expected: { type: "equals", value: "<reference transcript>" }`.
- Runner:
  - send audio as an `input_audio` part (base64 plus format) on chat models that accept audio input;
  - add an OpenAI-compatible `/audio/transcriptions` path for dedicated speech-to-text models, routed by the model's input modality;
  - `case_files.py` gains audio parts.
- Metrics:
  - `word_error_rate`: word-level edit distance after normalising case and punctuation, lower is better;
  - `character_error_rate` for languages without spaces;
  - ranking uses 1 − WER.
- Sample: 12 short clips (under 15 seconds) with names and numbers. They need licensed or synthetic recordings, so this is the one asset to source first.

**2. Speech translation (SPEECH_TRANSLATION)**
- Same audio input as step 1, plus `input.target_language`.
- Scored against a reference translation with the existing `factual_correctness` judge, or chrF for a deterministic score.

**3. Voice generation (TEXT_TO_SPEECH)**
- The runner stores generated audio as a result asset; Quick Compare's `GeneratedAsset` already carries audio.
- Pronunciation accuracy: transcribe the output with a fixed reference speech-to-text model and compute WER against the script.
- Naturalness needs human ratings. Add a "rate outputs" review step rather than inventing an automatic score.

**4. Video understanding (VIDEO_UNDERSTANDING)**
- Case files gain video (a size cap of about 50 MB, short clips).
- Send the clip as a `video_url` part to models with video input. For models without it, sample frames (1 per second, at most 32) as images, so image models can compete.
- Score with the existing judge metrics (`factual_correctness`, `answer_relevancy`), plus timestamp accuracy when the expected answer has times.

**5. Image and video generation (IMAGE_GENERATION, VIDEO_GENERATION)**
- Generated media is stored as result assets.
- Score with a vision judge against the prompt's required elements (`prompt_adherence`), plus a human preference review.
- Needs the judge to accept images and video frames; it is text-only today.

**Shared prerequisites:**
- Send model input and output modalities in the run payload (`build-submit-payload.ts` → Python `ModelMeta`), so the runner can pick the call path and reject mismatched models before spending credits.
- Credit estimates per audio second and per video second, instead of per case.
