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
| 7 | Project | Core Domain | `/api/orgs/:orgId/teams/:teamId/projects/*` | `projects` | Implemented |
| 8 | Preset | Core Domain | `/api/orgs/:orgId/presets/*` | `presets` | Partial |
| 8a | Evaluation Scenarios | Core Domain | `/api/orgs/:orgId/evaluation-scenarios/*` | `evaluationScenarios` | Implemented |
| 9 | Golden Dataset | Core Domain | `/api/orgs/:orgId/datasets/*` | `goldenDatasets`, `goldenDatasetVersions` | Implemented |
| 9a | Golden Synthesis | Core Domain | `/api/orgs/:orgId/datasets/synthesis-jobs/*`, `/documents` | `goldenSynthesisJobs`, `datasetSourceDocuments` | Implemented |
| 10 | Evaluation | Core Domain | `/api/orgs/:orgId/evaluations/*` | `evaluations`, `evaluationResults` | Partial |
| 11 | Model Registry | Core Domain | `/api/models/*`, `/api/providers/*`, `/api/registry/*`, `/api/admin/*` | `stagedModels`, `providers`, `inferenceModels` | Partial |
| 11a | Model Scoring | Core Domain | `/api/admin/scoring/*`, `/api/orgs/:orgId/model-matcher/preview` | `inferenceModels.scoring`, `systemConfig.modelScoring` | Phase A |
| 11d | Model Matcher | Core Domain | `/api/orgs/:orgId/model-matcher/*`, `/api/admin/ops/model-matcher-jobs` | `modelMatchers` | Phase C |
| 11e | Prompts | Core Domain | `/app/prompts`, `/api/orgs/:orgId/prompt-templates/*` | `promptTemplates` | Shipped |
| 11b | Model Collections | Core Domain | `/api/orgs/:orgId/model-collections/*` | `modelCollections` | Implemented |
| 11c | Analysis (Compare) | Core Domain | `/api/orgs/:orgId/analysis/compare` | — (reads registry) | Partial |
| 12 | Recommendation Engine | Core Domain | — (internal + preset/eval select APIs) | `recommendationSets` | Partial |
| 13 | Compliance | Governance | `/api/orgs/:orgId/compliance/*` | `compliancePolicies` | Planned |
| 14 | Drift | Governance | `/api/orgs/:orgId/drift/*` | `driftAlerts` | Partial |
| 15 | Billing | Finance | `/api/orgs/:orgId/billing/*` | `billingAccounts` | Partial |
| 16 | Report | Finance | `/api/orgs/:orgId/reports/*` | — (reads across collections) + file storage | Planned |
| 17 | API Key | Integration | `/api/orgs/:orgId/api-keys/*` | `apiKeys` | Partial |
| 18 | Webhook | Integration | `/api/orgs/:orgId/webhooks/*` | — (planned; Stripe inbound only) | Planned |
| 19 | Notification | Integration | — (internal) | — | Planned |
| 20 | Audit | Middleware | — (internal) + `/api/admin/audit` | `auditLogs` | Partial |
| 21 | System Config | Platform Admin | `/api/admin/config/*` | `systemConfig` | Partial |
| 22 | Admin | Platform Admin | `/api/admin/*`, `/api/admin/ops/*` | — (reads across collections) | Partial |
| 23 | Cross-service contracts | Control Plane | — (imported by API/client/mock) | — | Partial |
| 24 | Eval orchestrator | Control Plane | — (design only; runtime is HTTP client) | — | Planned |
| 25 | Trace metadata | Control Plane | — (internal) + callback handlers | `traces`, `traceEvents` (planned) | Planned |
| 26 | Realtime (SSE) | Control Plane | `/api/orgs/.../evaluations/:runId/stream` | — | Planned |
| 27 | Metrics aggregation | Control Plane | — (internal) + UI consumption | `metrics_runs`, `metrics_rollups` (planned) | Planned |

Registry refresh runs are not a separate index row. Definitions live in superadmin **Jobs** (`platformJobs`, `/app/admin/jobs`); each run is stored in `registryRefreshJobs` and executed by the in-process worker.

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

**Responsibility:** Permission evaluation for every authenticated request.

- Loads memberships for `(userId, organizationId, teamId?)`
- Resolves role → permissions via `rolePermissions` join
- Denies with 403 if required permission is missing
- System roles are seeded on deploy (SYS-3), immutable by org admins
- Org admins can create custom roles from the global permission set (Enterprise tier; not implemented)
- Enforcement lives in `apps/control-plane/src/lib/middleware/rbac.ts` (`requirePermission`, `requireSuperadmin`) plus `rbac.schema.ts` seeds — there is no separate `rbac.repository` / `rbac.service`

**Permissions:** `org.create`, `org.manage`, `org.delete`, `org.view`, `team.create`, `team.manage`, `team.delete`, `team.view`, `member.invite`, `member.remove`, `member.manage`, `project.create`, `project.read`, `project.update`, `project.delete`, `preset.create`, `preset.read`, `preset.update`, `preset.delete`, `collection.create`, `collection.read`, `collection.update`, `collection.delete`, `dataset.create`, `dataset.read`, `dataset.update`, `dataset.delete`, `evaluation.run`, `evaluation.read`, `evaluation.export`, `modelMatcher.run`, `modelMatcher.read`, `prompt.read`, `prompt.create`, `prompt.update`, `prompt.delete` (planned, UC-1.14), `model.browse`, `model.manage`, `compliance.configure`, `compliance.view`, `billing.manage`, `billing.view`, `audit.read`, `audit.export`, `system.configure`, `drift.configure`, `drift.view`, `report.generate`, `report.export`, `apikey.create`, `apikey.revoke`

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

**Responsibility:** Team-scoped folder for presets, datasets, and evaluations. **Not** a scenario workspace (workspaces are `presets` with `scenarioId`).

- System use case: SYS-8
- Scoped to `organizationId` + `teamId`
- Validates name uniqueness within team
- Enforces tier limits on projects per team

**Key fields:** `_id`, `organizationId`, `teamId`, `name`, `slug`, `description`, `status`, `createdBy`

---

### 8. Preset — Partial

**Responsibility:** Saved requirement profiles / **scenario workspaces** that define what the user needs (task type, performance thresholds, latency, budget, compliance, providers).

- Application use case: UC-1.3
- Documents with `scenarioId` are **workspaces** (`/app/workspaces`); see [`workspace-glossary.md`](./workspace-glossary.md)
- Matched against model registry to produce ranked recommendations
- Shareable across teams (subject to org policy; sharing incomplete)

**Key fields:** `_id`, `organizationId`, `teamId`, `projectId`, `name`, `scenarioId`, `requirements`, `shortlistedModelIds`, `validatedSelection`

---

### 8a. Evaluation Scenarios — Implemented

**Responsibility:** Global catalog of evaluation types (~60) used when creating a workspace.

- `GET /api/orgs/:orgId/evaluation-scenarios` lists/filters; detail by `scenarioId`
- Collection `evaluationScenarios` is global (not tenant-scoped)
- New workspace picks a catalog `id` as `scenarioId` on the preset; display name and Mongo `_id` are independent

**See:** `apps/control-plane/src/lib/modules/evaluation-scenarios/`

---

### 9. Golden Dataset

**Responsibility:** Upload, version, and validate domain-specific test data for evaluations.

- Application use cases: UC-1.6, UC-1.12 (synthesis intake)
- Intake: file upload, sample-catalog copy, or golden synthesis (documents/contexts)
- Stores metadata in MongoDB (`goldenDatasets` + `goldenDatasetVersions` with embedded samples)
- Versioned (immutable versions, new upload = new version)
- Contains: input prompts, expected outputs (ground truth), evaluation criteria; synthesized rows may include `context`, `sourceFile`, `metadata.synthesis`

**Key fields:** `_id`, `organizationId`, `teamId`, `projectId`, `name`, `currentVersion`, `format`, `status`

**See:** [`docs/03-modules/golden-dataset/`](../03-modules/golden-dataset/module-context.md), [`docs/00-product/golden-synthesis.md`](../00-product/golden-synthesis.md)

---

### 9a. Golden Synthesis

**Responsibility:** Generate draft goldens from documents or pasted context groups; human review; commit as a golden dataset.

- Application use cases: UC-1.12, UC-0.6 (ops)
- Control Plane persists `goldenSynthesisJobs` + `datasetSourceDocuments`; Execution Plane generates drafts (`POST /synthesis/run`)
- Statuses: `queued` → `parsing` → `generating` → `ready_for_review` → `committed` (also `failed` / `cancelled`)
- Credits: 2 per golden + 1 per document; deducted on commit
- Superadmin list: `/app/admin/ops#synthesis`

**Key fields:** `_id`, `organizationId`, `status`, `mode`, `provider`, `draftSamples`, `creditsEstimated`, `creditsCharged`, `executionJobId`

**See:** [`docs/03-modules/golden-synthesis/`](../03-modules/golden-synthesis/module-context.md)

---

### 10. Evaluation — Partial

**Responsibility:** Orchestrate **custom** evaluation runs against golden datasets from the **Control Plane**.

- Application use case: UC-1.7
- **Current runtime:** `POST .../evaluations/:id/run` submits via **`evaluation-backend-client`** (HTTP) to `EVALUATION_BACKEND_URL` / mock Execution Plane. No BullMQ/Redis.
- Target design: **202** + `runId`, statuses `queued` → `running` → `completed` | `failed` | `cancelled`, push callbacks and trace batches
- Per-sample rows in `evaluationResults`; workspace-scoped UI under `/app/workspaces/[id]/evaluations`

**Key fields:** `_id`, `organizationId`, `teamId`, `projectId`, `presetId`, `datasetId`, `modelIds`, `status`, `progress`, `recommendations`, …

**See:** [`docs/02-architecture/05-eval-pipeline.md`](../02-architecture/05-eval-pipeline.md), [`docs/03-modules/evaluation/module-context.md`](../03-modules/evaluation/module-context.md)

---

### 11. Model Registry — Partial

**Responsibility:** Global catalog of 100+ models across 20+ providers with pricing, benchmarks, compliance metadata.

- System use case: SYS-4, application use cases: UC-1.2, UC-0.2
- Read by all authenticated users. Write by superadmin only.
- **Staging vs live:** `stagedModels` ingest from OpenRouter / Artificial Analysis; superadmin **promotes** into live `inferenceModels`. Tenant browse uses the inference catalog.
- Tenant UI: `/app/registry` catalog browse. Named lists live at `/app/collections` (**Model Collections**). Admin: `/app/admin/registry?tab=staged|inference|scoring`
- **Registry refresh:** scheduled from `/app/admin/jobs` (`platformJobs`). Runs stay in `registryRefreshJobs` and execute in-process (`apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/`). After ingest, scoring is recomputed (failure is recorded on the run and does not fail ingest). Spec: [`docs/features/model-ingestion/README.md`](../features/model-ingestion/README.md).

**Provider key fields:** `_id`, `name`, `slug`, `regions`, `complianceCertifications`, `status`

**Staged / inference key fields:** `_id`, `providerId`, `identifier`, `displayName`, `capabilities`, `contextWindow`, `pricing`, `benchmarks`, `compliance`, `status`; inference also has `scoring`

**See:** [`docs/03-modules/model-registry/module-context.md`](../03-modules/model-registry/module-context.md)

---

### 11a. Model Scoring — Phase A

**Responsibility:** Computes a WiseStack **model score** on live `inferenceModels` so Model Matcher can pick the top N models in a category. Superadmins edit global weights and a per-model **manual boost** (additive 0–100).

Live trial **runs** are implemented as mock jobs in [Model Matcher](#11d-model-matcher--phase-b). Scoring itself remains ranking + admin UI + tenant preview.

```
computedScore = 100 * (
  wBench * benchNorm +
  wCost * (1 - costNorm) +
  wCtx * contextNorm +
  wPerf * generalPerfNorm +
  wRecency * recencyNorm
)
finalScore = computedScore + manualBoost
```

Default weights: benches 0.40, cost 0.20, context 0.15, general performance 0.15, recency 0.10. Recency exponential decay (half-life 180 days); unknown release date = 0.3. Missing factors use the category-cohort median. Sort by `finalScore` desc, then cheaper, then newer. Top N = 10.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET/PUT | `/api/admin/scoring/profile` | superadmin | Weights, top N, recency half-life, categories |
| POST | `/api/admin/scoring/recompute` | superadmin | Persist scores on all inference models |
| GET/PATCH | `/api/admin/scoring/models` | superadmin | Paginated scored catalog; PATCH sets `manualBoost` |
| GET | `/api/orgs/:orgId/model-matcher/preview` | `modelMatcher.read` + `enableModelMatcher` | Top N for category + optional providers |

**Invariants:** Only promoted inference models are scored. Preview skips `deprecated` / `inactive`. Weights must be non-negative and sum to 1 (±0.001). `manualBoost` 0–100 is additive after computed score so 100 always outranks any computed score.

**UI:** Superadmin Scoring tab `/app/admin/registry?tab=scoring` (`AdminScoringPanel.svelte`).

**See:** [`docs/03-modules/model-scoring/module-context.md`](../03-modules/model-scoring/module-context.md)

---

### 11d. Model Matcher — Phase C

**Responsibility:** Prompt-and-context bake-off against the top N scored models in a category. Sibling to Evaluations inside a workspace. Create = run; `job_id` === Mongo `_id`. OpenRouter chat on the Execution Plane when `FEATURE_OPENROUTER_MODEL_MATCHER` + `OPENROUTER_API_KEY`; otherwise mock.

- Tenant UI: `/app/workspaces/:id/model-matcher` (wizard + results; legacy `/trials` redirects), gated by `enableModelMatcher` + `modelMatcher.read`
- APIs: `GET/POST /api/orgs/:orgId/model-matcher`, estimate, GET+sync, cancel, winner, access, preview
- Credits: 1 per model (`model_matcher`); refund on fail/cancel/orphan; mixed per-model errors stay charged
- Winner appends resolved catalog `modelId` to a draft evaluation shortlist (successful outputs only)
- Live-run categories: `text-generation`, `reasoning`, `code`, `structured-outputs`, `tools`
- Ops: `/app/admin/ops` Model Matcher tab

**See:** [`docs/03-modules/model-matcher/module-context.md`](../03-modules/model-matcher/module-context.md)

---

### 11b. Model Collections — Implemented

**Responsibility:** Org/team **named lists** of inference catalog models (`inferenceIds`), resolved to catalog `modelIds` for evaluations.

- Tenant UI: `/app/collections` (`ModelCollectionsHubPage`), in the main nav next to Datasets. Legacy `/app/registry?tab=collections` redirects there.
- APIs: `GET/POST /api/orgs/:orgId/model-collections`; per-collection get/update/delete, share, export, eval-models
- Permissions: `collection.create|read|update|delete`
- Deep links: `/app/collections/[id]/evaluate`, `/app/collections/shared/[token]`

**See:** [`docs/03-modules/model-collections/module-context.md`](../03-modules/model-collections/module-context.md)

---

### 11c. Analysis (Compare) — Partial

**Responsibility:** Multi-dimensional **catalog compare** of 2–10 models (performance, cost, compliance, latency) from published registry data. Distinct from Evaluations and from Model Matcher.

- Application use case: UC-1.4
- `POST /api/orgs/:orgId/analysis/compare` (`model.browse`); optional `presetId` to augment selection
- UI: `/app/compare` (`CompareView` / `ComparisonTable`)
- Does **not** produce three-tier recommendations or run inference

**See:** [`docs/03-modules/analysis/implementation-status.md`](../03-modules/analysis/implementation-status.md)

---

### 12. Recommendation Engine — Partial

**Responsibility:** Generates three-tier recommendations from evaluation / preset matching.

- Produces: **Performance** (max capability), **Budget** (cost-optimized), **Balanced** (best value)
- Writes `recommendationSets` and fields on evaluations/presets; select APIs exist
- Each recommendation includes: selected model, projected cost, performance scores, compliance status, rationale summary

---

### 13–19. Governance, Finance, Integration Modules

These are Tier 2/3 features. Summary:

| Module | Responsibility | Tier | Status |
| --- | --- | --- | --- |
| **Compliance** | Org-wide compliance policies (HIPAA, GDPR, SOC2). Auto-filters non-compliant models. | T3 | Planned |
| **Drift** | Monitors registry changes against active presets. Schema, alerts list, watch endpoints exist; full scanner is not done. | T2 | Partial |
| **Billing** | Stripe checkout/portal/webhooks, credits, plans, admin grants. FinOps dashboards incomplete. | T1+ | Partial |
| **Report** | Generates audit, compliance, and financial reports as PDF/CSV. | T2/T3 | Planned |
| **API Key** | Hash-based org key storage, permission scoping, expiry, revocation; Bearer auth middleware. | T1+ | Partial |
| **Webhook** | Outbound event endpoints (design). Inbound Stripe webhook exists. | T2/T3 | Planned |
| **Notification** | Routes alerts to in-app, email, Slack, Jira, webhook. | T2/T3 | Planned |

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
| **System Config** | Feature flags (including `enableModelMatcher`), rate limits, default settings, scoring profile key `modelScoring`. Scoped to global/tier/org. |
| **Admin** | Superadmin dashboard: tenant listing, platform health, **Jobs** (`/app/admin/jobs`), **Platform Ops** (`/app/admin/ops`: evals, synthesis, execution plane, recent registry refresh runs), registry management (staged / inference / **scoring**), support tools. |

**Jobs (under Admin):** `/app/admin/jobs` and `/api/admin/jobs`. Registry refresh is the first job type. Every job requires an hourly, daily, or weekly UTC schedule and can also be run now. The maintenance route starts due jobs. Runs stay in `registryRefreshJobs`; list/detail/cancel remain on `/api/admin/ops/registry-refresh-jobs`. In-process worker; not a BullMQ queue.

---

### 23–27. Evaluation pipeline modules (Control Plane)

| # | Module | Responsibility |
| --- | --- | --- |
| **23** | **Cross-service contracts** | Zod-validated TypeScript types aligned with `contracts/*.schema.json` for every cross-boundary payload. |
| **24** | **Eval orchestrator** | **Planned.** Current dispatch is HTTP `evaluation-backend-client`. BullMQ producer/consumer is the target design only (`eval-orchestrator/design.md`). |
| **25** | **Trace metadata** | Store and query trace events for a run; diff expected vs actual. Design only. |
| **26** | **Realtime** | SSE gateway for live progress/trace. Design only. |
| **27** | **Metrics aggregation** | Per-run metrics, trends, compare runs. Design only. |
