# WiseStackAI — Main Modules Summary

> Include this file alongside `system-summary.md` when you need to understand module boundaries before generating or modifying code. For a specific module, also include its `docs/03-modules/<module>/module-context.md`.

Status values: **Implemented** (primary path in code), **Partial** (substantial code with known gaps), **Phase A** (scoring ranking only), **Phase C** (trials OpenRouter jobs; mock fallback), **Planned** (design only). Keep this column in sync with code.

---

## Module Index

| # | Module | Layer | Routes | Collections | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Auth (Better Auth) | Middleware | `/api/auth/*` | `user`, `session`, `account`, `verification` | Implemented |
| 2 | RBAC | Middleware | — (internal) | `roles`, `permissions`, `rolePermissions`, `memberships` | Partial |
| 3 | Organization | Tenant Lifecycle | `/api/orgs/*` | `organizations`, `billingAccounts` | Partial |
| 4 | Team | Tenant Lifecycle | `/api/orgs/:orgId/teams/*` | `teams` | Implemented |
| 5 | Membership | Tenant Lifecycle | `/api/orgs/:orgId/members/*` | `memberships` | Implemented |
| 6 | Invite | Tenant Lifecycle | `/api/invites/*` | `invites` | Partial |
| 7 | Project | Core Domain | `/api/orgs/:orgId/projects/*` | `projects` | Implemented |
| 8a | Benchmark Scenarios | Core Domain | `/api/orgs/:orgId/benchmark-scenarios/*` | `benchmarkScenarios` | Implemented |
| 9 | Golden Dataset | Core Domain | `/api/orgs/:orgId/datasets/*` | `goldenDatasets`, `goldenDatasetVersions` | Implemented |
| 9a | Golden Synthesis | Core Domain | `/api/orgs/:orgId/datasets/synthesis-jobs/*`, `/documents` | `goldenSynthesisJobs`, `datasetSourceDocuments` | Implemented |
| 10 | Benchmark | Core Domain | `/api/orgs/:orgId/benchmarks/*` | `benchmarks`, `benchmarkResults` | Partial |
| 11 | Model Registry | Core Domain | `/api/models/*`, `/api/providers/*`, `/api/registry/*`, `/api/admin/*` | `stagedModels`, `providers`, `inferenceModels` | Partial |
| 11a | Model Scoring | Core Domain | `/api/admin/scoring/*`, `/api/orgs/:orgId/quick-compare/preview` | `inferenceModels.scoring`, `systemConfig.modelScoring` | Phase A |
| 11d | Quick Compare | Core Domain | `/api/orgs/:orgId/quick-compare/*`, `/api/admin/ops/quick-compare-jobs` | `quickCompares` | Phase C |
| 11f | Examples | Core Domain | `/api/examples/*`, `/api/admin/examples/*`, `/app/admin/examples` | `exampleShowcases` | Implemented |
| 11e | Prompts | Core Domain | `/app/projects/:id/prompt`, `/api/orgs/:orgId/prompt-templates/*` | `promptTemplates` | Shipped |
| 11b | Model Collections | Core Domain | `/api/orgs/:orgId/model-collections/*` | `modelCollections` | Implemented |
| 11c | Analysis (Compare) | Core Domain | `/api/orgs/:orgId/analysis/compare` | — (reads registry) | Partial |
| 12 | Recommendation Engine | Core Domain | — (internal + benchmark and project select APIs) | `recommendationSets` | Partial |
| 13 | Compliance | Governance | `/api/orgs/:orgId/compliance/*` | `compliancePolicies` | Partial |
| 14 | Drift | Governance | `/api/orgs/:orgId/drift/*` | `driftAlerts` | Partial |
| 15 | Billing | Finance | `/api/orgs/:orgId/billing/*` | `billingAccounts` | Partial |
| 16 | Report | Finance | `/api/orgs/:orgId/reports/*` | — (reads across collections) + file storage | Partial |
| 17 | API Key | Integration | `/api/orgs/:orgId/api-keys/*` | `apiKeys` | Partial |
| 18 | Webhook | Integration | `/api/orgs/:orgId/webhooks/*` | `webhooks`, `webhookDeliveries` | Partial |
| 19 | Notification | Integration | `/api/orgs/:orgId/notifications/*` | `notifications`, `notificationPreferences` | Partial |
| 20 | Audit | Middleware | — (internal) + `/api/admin/audit` | `auditLogs` | Partial |
| 21 | System Config | Platform Admin | `/api/admin/config/*` | `systemConfig` | Partial |
| 22 | Admin | Platform Admin | `/api/admin/*`, `/api/admin/ops/*` | — (reads across collections) | Partial |
| 23 | Job queue and worker | Control Plane | — (internal); ops at `/api/admin/ops/queue-jobs` | `jobQueue`, `benchmarkUnitCheckpoints` | Implemented |
| 24 | Eval orchestrator | Control Plane | — (superseded by the job queue) | — | Superseded |
| 25 | Trace metadata | Control Plane | — | — | Not built (design archived) |
| 26 | Realtime (SSE) | Control Plane | — | — | Not built (design archived) |
| 27 | Metrics aggregation | Control Plane | — | — | Not built (design archived) |

Registry refresh runs are not a separate index row. Definitions live in superadmin **Jobs** (`platformJobs`, `/app/admin/jobs`); each run is stored in `registryRefreshJobs` and runs as a `registry_refresh` queue job in a worker.

---

## Module Details

### 1. Auth (Better Auth) — Implemented

**Responsibility:** User registration, login, session management, social OAuth.

- Server: `apps/control-plane/src/lib/auth.ts` → `getAuth()` (lazy-initialized `betterAuth` instance)
- Client: `apps/control-plane/src/lib/auth-client.ts` → `authClient`
- Reactive state: `apps/control-plane/src/lib/auth-state.svelte.ts`
- Route: `apps/control-plane/src/pages/api/auth/[...all].ts` (catch-all)
- Providers: email/password, Google, GitHub, X (Twitter)
- Collections managed by Better Auth: `user`, `session`, `account`, `verification`
- Database: MongoDB via `mongodbAdapter` from `better-auth/adapters/mongodb`

**Invariants:** Passwords hashed by Better Auth internally. Sessions are server-side (cookie-based). Token secret from `BETTER_AUTH_SECRET` env var.

---

### 2. RBAC — Partial

**Responsibility:** Permission benchmark for every authenticated request.

- Loads memberships for `(userId, organizationId, teamId?)`
- Resolves role → permissions via `rolePermissions` join
- Denies with 403 if required permission is missing
- System roles are seeded on deploy (SYS-3), immutable by org admins
- Org admins can create custom roles from the global permission set (Enterprise tier; not implemented)
- Enforcement lives in `apps/control-plane/src/lib/middleware/rbac.ts` (`requirePermission`, `requireSuperadmin`) plus `rbac.schema.ts` seeds — there is no separate `rbac.repository` / `rbac.service`

**Permissions:** see the generated [permission and flag inventory](../03-modules/rbac/permission-and-flag-inventory.md), which lists every permission and the roles holding it.

---

### 3. Organization — Partial

**Responsibility:** Tenant CRUD. Creates org with default settings, billing account, and default team.

- System use case: SYS-5
- Creates `organizations` doc + `billingAccounts` doc + default "General" team (owner also gets `team_admin` on General)
- Validates slug uniqueness
- If org admin email is existing user → creates membership; else → creates invite

**Key fields:** `_id`, `name`, `slug`, `ownerId`, `plan`, `settings`, `featureFlags`, `status`

---

### 4. Team — Implemented

**Responsibility:** Team CRUD within an organization.

- System use case: SYS-6
- Validates name uniqueness within org
- Creator automatically gets `team_admin` membership
- Enforces tier limits on team count

**Key fields:** `_id`, `organizationId`, `name`, `slug`, `description`, `createdBy`

---

### 5. Membership — Implemented

**Responsibility:** User-to-org and user-to-team role assignments.

- System use case: SYS-3, SYS-7
- Compound unique index: `(userId, organizationId, teamId)`
- `teamId: null` = org-level membership
- Supports multi-org users (a user can belong to multiple orgs)
- Org-scoped memberships also get default-team membership so workflow screens can resolve an active team

**Key fields:** `_id`, `userId`, `organizationId`, `teamId`, `roleId`

---

### 6. Invite — Partial

**Responsibility:** Token-based invitation flow for onboarding users.

- System use case: SYS-7
- Generates secure random token with 7-day TTL
- Acceptance: new user → registration + auto-accept; existing user → login + accept
- TTL index on `expiresAt` for automatic cleanup
- Gap: email send / resend is not fully wired

**Key fields:** `_id`, `organizationId`, `teamId`, `email`, `role`, `token`, `invitedBy`, `expiresAt`, `acceptedAt`

---

### 7. Project — Implemented

**Responsibility:** The unit of work for one use case. A project owns its datasets, prompts, Quick Compares, benchmarks and approved models. It has no scenario; each benchmark and Quick Compare picks one.

- System use case: SYS-8
- Scoped to `organizationId`; `teamId` is null for org-level projects
- Validates name uniqueness within the team (or the org when no team)
- Enforces tier limits on projects per org (`maxProjects`)
- UI: `/app/projects/:id` (Overview, Prompt, Shortlist, Benchmark, Decide, Monitor, Datasets, Settings)

- **Owner:** `ownerId` (falls back to `createdBy`). The owner sees private projects and can rename, archive or delete; org admins can too. Transfer from Settings → Owner (`PUT …/projects/:id/owner`); audited and notified.

**Key fields:** `_id`, `organizationId`, `teamId`, `name`, `description`, `requirements` (compliance), `visibility`, `status`, `ownerId`, `pinnedPrompt`, `createdBy`

**See:** `apps/control-plane/src/lib/modules/projects/`

---

### 8a. Benchmark Scenarios — Implemented

**Responsibility:** Global catalog of benchmark types (~60) chosen per benchmark and per Quick Compare.

- `GET /api/orgs/:orgId/benchmark-scenarios` lists/filters; detail by `scenarioId`
- Collection `benchmarkScenarios` is global (not tenant-scoped)
- Each benchmark and Quick Compare stores a catalog `id` as `scenarioId` (null on Quick Compare means General); display name and Mongo `_id` are independent

**See:** `apps/control-plane/src/lib/modules/benchmark-scenarios/`

---

### 9. Golden Dataset

**Responsibility:** Upload, version, and validate domain-specific test data for benchmarks.

- Application use cases: UC-1.6, UC-1.12 (synthesis intake)
- Intake: file upload, sample-catalog copy, or golden synthesis (documents/contexts)
- Stores metadata in MongoDB (`goldenDatasets` + `goldenDatasetVersions` with embedded samples)
- Versioned (immutable versions, new upload = new version)
- Contains: input prompts, expected outputs (ground truth), benchmark criteria; synthesized rows may include `context`, `sourceFile`, `metadata.synthesis`

**Key fields:** `_id`, `organizationId`, `teamId`, `projectId`, `name`, `currentVersion`, `format`, `status`

**See:** [`docs/03-modules/golden-dataset/`](../03-modules/golden-dataset/module-context.md), [`docs/00-product/golden-synthesis.md`](../00-product/golden-synthesis.md)

---

### 9a. Golden Synthesis

**Responsibility:** Generate draft goldens from documents or pasted context groups; human review; commit as a golden dataset.

- Application use cases: UC-1.12, UC-0.6 (ops)
- Control Plane persists `goldenSynthesisJobs` + `datasetSourceDocuments`; a worker generates drafts (`golden_synthesis` job)
- Statuses: `queued` → `parsing` → `generating` → `ready_for_review` → `committed` (also `failed` / `cancelled`)
- Credits: 2 per golden + 1 per document; deducted on commit
- Superadmin list: `/app/admin/ops#synthesis`

**Key fields:** `_id`, `organizationId`, `status`, `mode`, `provider`, `draftSamples`, `creditsEstimated`, `creditsCharged`, `executionJobId`

**See:** [`docs/03-modules/golden-synthesis/`](../03-modules/golden-synthesis/module-context.md)

---

### 10. Benchmark — Partial

**Responsibility:** Orchestrate **custom** benchmark runs against golden datasets from the **Control Plane**.

- Application use case: UC-1.7
- **Runtime:** `POST .../benchmarks/:id/run` returns **202** + `runId` and queues a `benchmark_run` job in MongoDB; a worker runs it (`benchmark-job.ts`, `runtime/benchmark-runtime.ts`), checkpointing each finished unit. No BullMQ/Redis.
- Statuses `queued` → `running` → `completed` | `failed` | `cancelled`; progress and traces pushed to open pages
- Per-sample rows in `benchmarkResults`; project-scoped UI under `/app/projects/[id]/benchmark`

**Key fields:** `_id`, `organizationId`, `teamId`, `projectId`, `scenarioId`, `promptChoice`, `datasetId`, `modelIds`, `status`, `progress`, `recommendations`, …

**See:** [`docs/02-architecture/05-eval-pipeline.md`](../02-architecture/05-eval-pipeline.md), [`docs/03-modules/benchmark/module-context.md`](../03-modules/benchmark/module-context.md)

---

### 11. Model Registry — Partial

**Responsibility:** Global catalog of 100+ models across 20+ providers with pricing, benchmarks, compliance metadata.

- System use case: SYS-4, application use cases: UC-1.2, UC-0.2
- Read by all authenticated users. Write by superadmin only.
- **Staging vs live:** `stagedModels` ingest from OpenRouter / Artificial Analysis; superadmin **promotes** into live `inferenceModels`. Tenant browse uses the inference catalog.
- Tenant UI: `/app/registry` catalog browse. Named lists live at `/app/collections` (**Model Collections**). Admin: `/app/admin/registry?tab=staged|inference|scoring`
- **Registry refresh:** scheduled from `/app/admin/jobs` (`platformJobs`). Runs stay in `registryRefreshJobs` and execute as `registry_refresh` queue jobs in a worker (`apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/`). After ingest, scoring is recomputed (failure is recorded on the run and does not fail ingest). Spec: [`docs/features/model-ingestion/README.md`](../features/model-ingestion/README.md).

**Provider key fields:** `_id`, `name`, `slug`, `regions`, `complianceCertifications`, `status`

**Staged / inference key fields:** `_id`, `providerId`, `identifier`, `displayName`, `capabilities`, `contextWindow`, `pricing`, `benchmarks`, `compliance`, `status`; inference also has `scoring`

**See:** [`docs/03-modules/model-registry/module-context.md`](../03-modules/model-registry/module-context.md)

---

### 11a. Model Scoring — Phase A

**Responsibility:** Computes a WiseStack **model score** on live `inferenceModels` so Quick Compare can pick the top N models in a category. Superadmins edit global weights and a per-model **manual boost** (additive 0–100).

Scores are computed from real ingested metadata (Artificial Analysis leaderboard scores, OpenRouter price, context and release date) plus Quick Compare winners from live runs; nothing is mocked. "Mock" applies only to Quick Compare **runs** under `INFERENCE_MODE=mock`. Benchmarks are percentile-ranked per key; the Intelligence Index is counted once (general performance); price and context use a clipped log scale with free = cheapest; models without quality data take a lower-quartile prior and show a **Data** coverage of None. Coverage depends on an Artificial Analysis connection with an API key. Details and remaining work (validation harness): [`model-scoring/module-context.md`](../03-modules/model-scoring/module-context.md#are-the-scores-real).

```
computedScore = clamp(0, 100,
  100 * (wBench*bench + wCost*(1 - cost) + wCtx*context + wPerf*perf + wRecency*recency)
  + evidence
)
finalScore = computedScore + manualBoost
```

Default weights: benches 0.40, cost 0.20, context 0.15, general performance 0.15, recency 0.10. `bench` = mean of per-key percentile ranks of the category benchmarks; `perf` = percentile of the Intelligence Index (never also a bench key). Cost and context: log scale, clipped to the 5th–95th percentile; free = cheapest; unknown = median. Recency: exponential decay (half-life 180 days); unknown release date = 0.3. A missing quality factor is replaced by the other one; with neither, both are 0.25 (lower quartile), and `breakdown.coverage` records it. `evidence` = ±10 points max from live Quick Compare winners in the category. Sort by `finalScore` desc, then boost, cheaper, newer. Top N = 10.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET/PUT | `/api/admin/scoring/profile` | superadmin | Weights, top N, recency half-life, categories |
| POST | `/api/admin/scoring/recompute` | superadmin | Persist scores on all inference models |
| GET/PATCH | `/api/admin/scoring/models` | superadmin | Paginated scored catalog; PATCH sets `manualBoost` |
| GET | `/api/orgs/:orgId/quick-compare/preview` | `quickCompare.read` + `enableQuickCompare` | Top N for category + optional providers |

**Invariants:** Only promoted inference models are scored. Preview skips `deprecated` / `inactive`. Weights must be non-negative and sum to 1 (±0.001). `manualBoost` 0–100 is additive after computed score so 100 always outranks any computed score.

**UI:** Superadmin Scoring tab `/app/admin/registry?tab=scoring` (`AdminScoringPanel.svelte`).

**See:** [`docs/03-modules/model-scoring/module-context.md`](../03-modules/model-scoring/module-context.md)

---

### 11d. Quick Compare — Phase C

**Responsibility:** Prompt-and-context bake-off against the top N scored models in a category. Sibling to Benchmarks inside a project. Create = run; `job_id` === Mongo `_id`. Runs as a `quick_compare` worker job: live provider calls with `INFERENCE_MODE=live`; sample output in mock mode.

- Tenant UI: `/app/projects/:id/shortlist` (wizard + results), gated by `enableQuickCompare` (on for every plan) + `quickCompare.read`
- APIs: `GET/POST /api/orgs/:orgId/quick-compare`, estimate, GET+sync, cancel, winner, access, preview
- Credits: 1 per model (`quick_compare`); refund on fail/cancel/orphan; mixed per-model errors stay charged
- Winner appends resolved catalog `modelId` to a draft benchmark shortlist (successful outputs only)
- Live-run categories: `text-generation`, `reasoning`, `code`, `structured-outputs`, `tools`
- Ops: `/app/admin/ops` Quick Compare tab

**See:** [`docs/03-modules/quick-compare/module-context.md`](../03-modules/quick-compare/module-context.md)

---

### 11f. Examples — Implemented

**Responsibility:** Shared, pre-run benchmark and Quick Compare examples (support ticket routing, legal summarization, document Q&A, image generation) that users open, copy or adapt into their own project.

- Runs live in a platform org (`wisestack-examples`); results are cached in `exampleShowcases`
- **Automatic:** after every registry refresh and on the maintenance tick, `autoFillExamples` starts missing examples and retries failed ones every 6 hours, as the first superadmin. No button press is needed on a new install once the registry has scored models.
- Superadmin review at `/app/admin/examples`: open any example to see its setup, outputs and error; regenerate one (`POST /api/admin/examples/generate { keys }`), fill missing, or clear all. Detail: `GET /api/admin/examples/:kind/:scenarioId`.
- Live models need `OPENROUTER_API_KEY` and `FEATURE_OPENROUTER_QUICK_COMPARE`; otherwise sample output.

**See:** `apps/control-plane/src/lib/features/examples/`

---

### 11b. Model Collections — Implemented

**Responsibility:** Org/team **named lists** of inference catalog models (`inferenceIds`), resolved to catalog `modelIds` for benchmarks.

- Tenant UI: `/app/collections` (`ModelCollectionsHubPage`), in the main nav next to Datasets. Legacy `/app/registry?tab=collections` redirects there.
- APIs: `GET/POST /api/orgs/:orgId/model-collections`; per-collection get/update/delete, share, export, eval-models
- Permissions: `collection.create|read|update|delete`
- Deep links: `/app/collections?collection=<id>&benchmark=1` (opens the "Benchmark" project dialog; the old `/app/collections/[id]/evaluate` redirects here), `/app/collections/shared/[token]`
- Benchmarking a collection: pick a project (or create one), then `/app/projects/:id/benchmark/new?collectionId=<id>` starts the shortlist from the collection.

**See:** [`docs/03-modules/model-collections/module-context.md`](../03-modules/model-collections/module-context.md)

---

### 11c. Analysis (Compare) — Partial

**Responsibility:** Multi-dimensional **catalog compare** of 2–10 models (performance, cost, compliance, latency) from published registry data. Distinct from Benchmarks and from Quick Compare.

- Application use case: UC-1.4
- `POST /api/orgs/:orgId/analysis/compare` (`model.browse`); optional `projectId` to augment selection
- UI: `/app/compare` (`CompareView` / `ComparisonTable`)
- Does **not** produce three-tier recommendations or run inference

**See:** [`docs/03-modules/analysis/implementation-status.md`](../03-modules/analysis/implementation-status.md)

---

### 12. Recommendation Engine — Partial

**Responsibility:** Generates three-tier recommendations from benchmark results and project matching.

- Produces: **Performance** (max capability), **Budget** (cost-optimized), **Balanced** (best value)
- Writes `recommendationSets` and fields on benchmarks; select APIs exist
- Each recommendation includes: selected model, projected cost, performance scores, compliance status, rationale summary

---

### 13–19. Governance, Finance, Integration Modules

These are Tier 2/3 features. Summary:

| Module | Responsibility | Tier | Status |
| --- | --- | --- | --- |
| **Compliance** | Org-wide compliance policies (HIPAA, GDPR, SOC2). Auto-filters non-compliant models. | T3 | Partial |
| **Drift** | Monitors registry changes against approved project models. Schema, alerts list, watch endpoints exist; full scanner is not done. | T2 | Partial |
| **Billing** | Stripe checkout/portal/webhooks, credits, plans, admin grants. FinOps dashboards incomplete. | T1+ | Partial |
| **Report** | Generates audit, compliance, and financial reports (JSON/CSV today; PDF planned). | T2/T3 | Partial |
| **API Key** | Hash-based org key storage, permission scoping, expiry, revocation; Bearer auth middleware. | T1+ | Partial |
| **Webhook** | Signed outbound event endpoints with retries and a delivery log. Inbound Stripe webhook exists. | T2/T3 | Partial |
| **Notification** | In-app notifications to each event's recipients, with per-user muting; webhooks. Email, Slack and Teams planned. | T2/T3 | Partial |

---

### 20. Audit — Partial

**Responsibility:** Immutable event log for every state-changing operation.

- System use case: SYS-12
- Write path used widely from route handlers; superadmin read at `/api/admin/audit`
- Write-only (application code cannot update or delete entries)
- Gap: org-scoped audit list/export APIs
- Each entry: `timestamp`, `actor`, `action`, `resourceType`, `resourceId`, `organizationId`, `before`, `after`, `metadata`

---

### 21–22. Platform Admin Modules

| Module | Responsibility |
| --- | --- |
| **System Config** | Feature flags, rate limits, default settings, scoring profile key `modelScoring`. Scoped to global/tier/org. Every feature is on for every plan; credits gate paid actions. `enableDriftMonitoring` is the only release flag, off until a superadmin opens it. |
| **Admin** | Superadmin dashboard: tenant listing, platform health, **Jobs** (`/app/admin/jobs`), **Platform Ops** (`/app/admin/ops`: evals, synthesis, job queue and workers, recent registry refresh runs), **Examples** review (`/app/admin/examples`), registry management (staged / inference / **scoring**), support tools. |

**Jobs (under Admin):** `/app/admin/jobs` and `/api/admin/jobs`. Registry refresh is the first job type. Every job requires an hourly, daily, or weekly UTC schedule and can also be run now. The maintenance route starts due jobs. Runs stay in `registryRefreshJobs`; list/detail/cancel remain on `/api/admin/ops/registry-refresh-jobs`. In-process worker; not a BullMQ queue.

---

### 23–27. Benchmark pipeline modules (Control Plane)

| # | Module | Responsibility |
| --- | --- | --- |
| **23** | **Job queue and worker** | MongoDB queue (`lib/modules/job-queue/`) with leases, retries and cancel; worker processes (`ROLE=worker`) run benchmarks, synthesis, Quick Compare and Quick Prompt. |
| **24** | **Eval orchestrator** | **Superseded** by the job queue. The old BullMQ design is archived in `docs/archive/unbuilt-modules/eval-orchestrator.md`. |
| **25** | **Trace metadata** | Store and query trace events for a run; diff expected vs actual. Not built; design archived in `docs/archive/unbuilt-modules/`. |
| **26** | **Realtime** | SSE gateway for live benchmark progress/trace. Not built (Quick Compare has its own SSE route); design archived in `docs/archive/unbuilt-modules/`. |
| **27** | **Metrics aggregation** | Per-run metrics, trends, compare runs. Not built; design archived in `docs/archive/unbuilt-modules/`. |
