# WiseStackAI — Main Modules Summary

> Include this file alongside `system-summary.md` when you need to understand module boundaries before generating or modifying code. For a specific module, also include its `docs/03-modules/<module>/module-context.md`.

---

## Module Index

| # | Module | Layer | Routes | Collections | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Auth (Better Auth) | Middleware | `/api/auth/*` | `user`, `session`, `account`, `verification` | Implemented |
| 2 | RBAC | Middleware | — (internal) | `roles`, `permissions`, `rolePermissions`, `memberships` | Planned |
| 3 | Organization | Tenant Lifecycle | `/api/orgs/*` | `organizations`, `billingAccounts` | Planned |
| 4 | Team | Tenant Lifecycle | `/api/orgs/:orgId/teams/*` | `teams` | Planned |
| 5 | Membership | Tenant Lifecycle | `/api/orgs/:orgId/members/*` | `memberships` | Planned |
| 6 | Invite | Tenant Lifecycle | `/api/invites/*` | `invites` | Planned |
| 7 | Project | Core Domain | `/api/orgs/:orgId/teams/:teamId/projects/*` | `projects` | Planned |
| 8 | Preset | Core Domain | `/api/orgs/:orgId/presets/*` | `presets` | Planned |
| 9 | Golden Dataset | Core Domain | `/api/orgs/:orgId/datasets/*` | `goldenDatasets`, `goldenDatasetVersions` | Implemented (see module status) |
| 9a | Golden Synthesis | Core Domain | `/api/orgs/:orgId/datasets/synthesis-jobs/*`, `/documents` | `goldenSynthesisJobs`, `datasetSourceDocuments` | Implemented |
| 10 | Evaluation | Core Domain | `/api/orgs/:orgId/evaluations/*` | `evaluations`, `evaluationResults` | Planned |
| 11 | Model Registry | Core Domain | `/api/models/*`, `/api/providers/*` | `stagedModels`, `providers`, `inferenceModels` | Planned |
| 11a | Model Scoring | Core Domain | `/api/admin/scoring/*`, `/api/orgs/:orgId/trials/preview` | `inferenceModels.scoring`, `systemConfig.modelScoring` | Phase A |
| 12 | Recommendation Engine | Core Domain | — (internal, called by Evaluation) | — (writes to `evaluations`) | Planned |
| 13 | Compliance | Governance | `/api/orgs/:orgId/compliance/*` | `compliancePolicies` | Planned |
| 14 | Drift | Governance | `/api/orgs/:orgId/drift/*` | `driftAlerts` | Planned |
| 15 | Billing | Finance | `/api/orgs/:orgId/billing/*` | `billingAccounts` | Planned |
| 16 | Report | Finance | `/api/orgs/:orgId/reports/*` | — (reads across collections) + file storage | Planned |
| 17 | API Key | Integration | `/api/orgs/:orgId/api-keys/*` | `apiKeys` | Planned |
| 18 | Webhook | Integration | `/api/orgs/:orgId/webhooks/*` | — (planned) | Planned |
| 19 | Notification | Integration | — (internal) | — | Planned |
| 20 | Audit | Middleware | — (internal middleware) | `auditLogs` | Planned |
| 21 | System Config | Platform Admin | `/api/admin/config/*` | `systemConfig` | Planned |
| 22 | Admin | Platform Admin | `/api/admin/*`, `/api/admin/ops/*` | — (reads across collections) | Implemented (partial; Platform Ops shipped) |
| 23 | Cross-service contracts | Control Plane | — (imported by API/worker/mock) | — | Partial (schemas + Zod; see `contracts/`) |
| 24 | Eval orchestrator | Control Plane | — (internal) + worker script | Redis job metadata | Planned (BullMQ path per `tasks/eval-implementation-plan.md`) |
| 25 | Trace metadata | Control Plane | — (internal) + callback handlers | `traces`, `traceEvents` (planned) | Planned |
| 26 | Realtime (SSE) | Control Plane | `/api/orgs/.../evaluations/:runId/stream` | — | Planned |
| 27 | Metrics aggregation | Control Plane | — (internal) + UI consumption | `metrics_runs`, `metrics_rollups` (planned) | Planned |

---

## Module Details

### 1. Auth (Better Auth) — Implemented

**Responsibility:** User registration, login, session management, social OAuth.

- Server: `src/lib/auth.ts` → `getAuth()` (lazy-initialized `betterAuth` instance)
- Client: `src/lib/auth-client.ts` → `authClient`
- Reactive state: `src/lib/auth-state.svelte.ts`
- Route: `src/pages/api/auth/[...all].ts` (catch-all)
- Providers: email/password, Google, GitHub, X (Twitter)
- Collections managed by Better Auth: `user`, `session`, `account`, `verification`
- Database: MongoDB via `mongodbAdapter` from `better-auth/adapters/mongodb`

**Invariants:** Passwords hashed by Better Auth internally. Sessions are server-side (cookie-based). Token secret from `BETTER_AUTH_SECRET` env var.

---

### 2. RBAC

**Responsibility:** Permission evaluation for every authenticated request.

- Loads memberships for `(userId, organizationId, teamId?)`
- Resolves role → permissions via `rolePermissions` join
- Denies with 403 if required permission is missing
- System roles are seeded on deploy (SYS-3), immutable by org admins
- Org admins can create custom roles from the global permission set (Enterprise tier)

**Permissions:** `org.create`, `org.manage`, `org.delete`, `org.view`, `team.create`, `team.manage`, `team.delete`, `team.view`, `member.invite`, `member.remove`, `member.manage`, `project.create`, `project.read`, `project.update`, `project.delete`, `preset.create`, `preset.read`, `preset.update`, `preset.delete`, `dataset.create`, `dataset.read`, `dataset.update`, `dataset.delete`, `evaluation.run`, `evaluation.read`, `evaluation.export`, `trial.run`, `trial.read`, `model.browse`, `model.manage`, `compliance.configure`, `compliance.view`, `billing.manage`, `billing.view`, `audit.read`, `audit.export`, `system.configure`, `drift.configure`, `drift.view`, `report.generate`, `report.export`, `apikey.create`, `apikey.revoke`

---

### 3. Organization

**Responsibility:** Tenant CRUD. Creates org with default settings, billing account, and default team.

- System use case: SYS-5
- Creates `organizations` doc + `billingAccounts` doc + default "General" team
- Validates slug uniqueness
- If org admin email is existing user → creates membership; else → creates invite

**Key fields:** `_id`, `name`, `slug`, `ownerId`, `plan`, `settings`, `featureFlags`, `status`

---

### 4. Team

**Responsibility:** Team CRUD within an organization.

- System use case: SYS-6
- Validates name uniqueness within org
- Creator automatically gets `team_admin` membership
- Enforces tier limits on team count

**Key fields:** `_id`, `organizationId`, `name`, `slug`, `description`, `createdBy`

---

### 5. Membership

**Responsibility:** User-to-org and user-to-team role assignments.

- System use case: SYS-3, SYS-7
- Compound unique index: `(userId, organizationId, teamId)`
- `teamId: null` = org-level membership
- Supports multi-org users (a user can belong to multiple orgs)

**Key fields:** `_id`, `userId`, `organizationId`, `teamId`, `roleId`

---

### 6. Invite

**Responsibility:** Token-based invitation flow for onboarding users.

- System use case: SYS-7
- Generates secure random token with 7-day TTL
- Acceptance: new user → registration + auto-accept; existing user → login + accept
- TTL index on `expiresAt` for automatic cleanup

**Key fields:** `_id`, `organizationId`, `teamId`, `email`, `role`, `token`, `invitedBy`, `expiresAt`, `acceptedAt`

---

### 7. Project

**Responsibility:** Workspace within a team for organizing presets, datasets, and evaluations.

- System use case: SYS-8
- Scoped to `organizationId` + `teamId`
- Validates name uniqueness within team
- Enforces tier limits on projects per team

**Key fields:** `_id`, `organizationId`, `teamId`, `name`, `slug`, `description`, `status`, `createdBy`

---

### 8. Preset

**Responsibility:** Saved requirement profiles that define what the user needs (task type, performance thresholds, latency, budget, compliance, providers).

- Application use case: UC-1.3
- Matched against model registry to produce ranked recommendations
- Shareable across teams (subject to org policy)
- Reusable for repeated evaluations

**Key fields:** `_id`, `organizationId`, `teamId`, `projectId`, `name`, `requirements` (task type, min performance, max latency, budget ceiling, compliance certifications, provider preferences, deployment constraints)

---

### 9. Golden Dataset

**Responsibility:** Upload, version, and validate domain-specific test data for evaluations.

- Application use cases: UC-1.6, UC-1.12 (synthesis intake)
- Intake: file upload, sample-catalog copy, or golden synthesis (documents/contexts)
- Stores metadata in MongoDB (`goldenDatasets` + `goldenDatasetVersions` with embedded samples)
- Versioned (immutable versions, new upload = new version)
- Contains: input prompts, expected outputs (ground truth), evaluation criteria; synthesized rows may include `context`, `sourceFile`, `synthesisMetadata`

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

### 10. Evaluation

**Responsibility:** Orchestrate **custom** evaluation runs against golden datasets from the **Control Plane**.

- Application use case: UC-1.7
- Run endpoint returns **202** with **`runId`**; evaluation status **`queued`**; worker dispatches **`EvalRunRequest`** to **Execution Plane** (Python) or mock via **`EXECUTION_PLANE_URL`**
- Results and recommendations arrive via **internal callbacks** (`EvaluationResult`); optional trace batches via **`/trace`** (persisted when trace-metadata lands)
- Per-sample rows in `evaluationResults`

**Statuses:** `queued` → `running` → `completed` | `failed` | `cancelled` (migrate legacy `pending` → `queued`)

**Key fields:** `_id`, `organizationId`, `teamId`, `projectId`, `presetId`, `datasetId`, `modelIds`, `status`, `progress`, `recommendations`, …

**See:** [`docs/02-architecture/05-eval-pipeline.md`](../02-architecture/05-eval-pipeline.md), [`docs/03-modules/evaluation/module-context.md`](../03-modules/evaluation/module-context.md)

---

### 11. Model Registry

**Responsibility:** Global catalog of 100+ models across 20+ providers with pricing, benchmarks, compliance metadata.

- System use case: SYS-4, application use case: UC-1.2
- Read by all authenticated users. Write by superadmin only.
- Two collections: `providers` (company-level) and `stagedModels` (per-model staging from external sources)

**Provider key fields:** `_id`, `name`, `slug`, `regions`, `complianceCertifications`, `status`

**Model key fields:** `_id`, `providerId`, `identifier`, `displayName`, `capabilities`, `contextWindow`, `pricing`, `benchmarks`, `compliance`, `status`

---

### 12. Recommendation Engine

**Responsibility:** Generates three-tier recommendations from evaluation results.

- Internal module (no routes, called by Evaluation module after scoring)
- Produces: **Performance** (max capability), **Budget** (cost-optimized), **Balanced** (best value)
- Each recommendation includes: selected model, projected cost, performance scores, compliance status, rationale summary

---

### 13–19. Governance, Finance, Integration Modules

These are Tier 2/3 features. Summary:

| Module | Responsibility | Tier |
| --- | --- | --- |
| **Compliance** | Org-wide compliance policies (HIPAA, GDPR, SOC2). Auto-filters non-compliant models. | T3 |
| **Drift** | Monitors registry changes against active presets. Creates alerts when thresholds breached. | T2 |
| **Billing** | Stripe integration. Subscription lifecycle, usage tracking, tier enforcement. | T1+ |
| **Report** | Generates audit, compliance, and financial reports as PDF/CSV. | T2/T3 |
| **API Key** | Hash-based key storage, permission scoping, expiry, revocation. | T1+ |
| **Webhook** | Manages outbound event endpoints, routing, retry. | T2/T3 |
| **Notification** | Routes alerts to correct channels (in-app, email, Slack, Jira, webhook). | T2/T3 |

---

### 20. Audit

**Responsibility:** Immutable event log for every state-changing operation.

- System use case: SYS-12
- Implemented as middleware that runs after route handlers on all mutating requests
- Write-only (application code cannot update or delete entries)
- Each entry: `timestamp`, `actor`, `action`, `resourceType`, `resourceId`, `organizationId`, `before`, `after`, `metadata`

---

### 21–22. Platform Admin Modules

| Module | Responsibility |
| --- | --- |
| **System Config** | Feature flags, rate limits, default settings, maintenance windows. Scoped to global/tier/org. |
| **Admin** | Superadmin dashboard: tenant listing, platform health, **Platform Ops** (`/app/admin/ops`: evals, synthesis, execution plane, registry refresh), registry management, support tools. |

---

### 23–27. Evaluation pipeline modules (Control Plane)

| # | Module | Responsibility |
| --- | --- | --- |
| **23** | **Cross-service contracts** | Zod-validated TypeScript types aligned with `contracts/*.schema.json` for every cross-boundary payload. |
| **24** | **Eval orchestrator** | BullMQ producer/consumer, HTTP client to Execution Plane, stuck-job monitor. |
| **25** | **Trace metadata** | Store and query trace events for a run; diff expected vs actual. |
| **26** | **Realtime** | SSE gateway for live progress/trace (in-process bus first; Redis pub/sub optional later). |
| **27** | **Metrics aggregation** | Per-run metrics, trends, compare runs, Pareto-style views (fed from result callback). |
