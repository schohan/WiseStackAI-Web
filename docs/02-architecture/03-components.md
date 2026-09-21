# WiseStackAI — C4 Level 3: Component Diagram

The component diagram zooms into the API Layer and Background Worker containers to show the internal modules, their responsibilities, and how they collaborate. This is the level where system use cases map directly to code modules.

**Source documents:** [system-use-cases.md](../00-product/system-use-cases.md), [user-stories-by-module.md](../00-product/user-stories-by-module.md), [auth-context.md](../03-modules/auth/auth-context.md), [05-eval-pipeline.md](./05-eval-pipeline.md)

---

## API Layer — Component Overview

The API layer is organized into five module groups arranged in dependency order. Requests flow through middleware first, then into the appropriate module group. All modules access data through the shared data layer.

```mermaid
graph LR
    subgraph "Request Flow"
        MW["Middleware
        ─────────────
        Auth
        RBAC
        Tenant Context
        Rate Limiter
        Audit"]
    end

    MW --> ADMIN
    MW --> TENANT
    MW --> CORE
    MW --> GOV
    MW --> INTEG

    subgraph "Module Groups"
        ADMIN["Platform Admin
        ──────────────
        Admin Module
        System Config"]

        TENANT["Tenant Lifecycle
        ───────────────
        Organization
        Team
        Membership
        Invite"]

        CORE["Core Domain
        ───────────
        Project
        Preset
        Dataset
        Evaluation
        Model Registry
        Recommendation Engine"]

        GOV["Governance & Finance
        ────────────────────
        Compliance
        Drift
        Billing
        Report"]

        INTEG["Integration
        ──────────
        API Key
        Webhook
        Notification"]
    end

    subgraph "Data Layer"
        DB[("MongoDB")]
        FS[("File Storage")]
        CACHE[("Cache")]
    end

    ADMIN --> DB
    TENANT --> DB
    CORE --> DB
    CORE --> FS
    GOV --> DB
    INTEG --> DB
    MW --> CACHE
```

### Module group dependencies

Each group can depend on the groups above it. No upward or circular dependencies.

```mermaid
graph TD
    A[Platform Admin] --> B[Tenant Lifecycle]
    B --> C[Core Domain]
    C --> D[Governance & Finance]
    C --> E[Integration]
    D --> E
```

| Group | Contains | Depends On |
| --- | --- | --- |
| **Platform Admin** | Admin, System Config | Data layer only |
| **Tenant Lifecycle** | Organization, Team, Membership, Invite | Platform Admin (for config) |
| **Core Domain** | Project, Preset, Dataset, Evaluation, Registry, Recommendations | Tenant Lifecycle (orgId/teamId context) |
| **Governance & Finance** | Compliance, Drift, Billing, Report | Core Domain (filters scenario presets; watches selected evaluations and final model selections) |
| **Integration** | API Key, Webhook, Notification | Core Domain + Governance (delivers events outbound) |

---

## Module Descriptions

### Middleware Chain

Every request passes through these in order. They are not business modules — they are cross-cutting infrastructure.

```mermaid
graph LR
    REQ[Incoming Request] --> AUTH_MW[Auth Middleware]
    AUTH_MW --> RBAC_MW[RBAC Middleware]
    RBAC_MW --> TENANT_MW[Tenant Context]
    TENANT_MW --> RATE_MW[Rate Limiter]
    RATE_MW --> HANDLER[Route Handler]
    HANDLER --> AUDIT_MW[Audit Middleware]
    AUDIT_MW --> RES[Response]
```

| Middleware | Responsibility | System Use Case |
| --- | --- | --- |
| **Auth Middleware** | Validates session cookie or API key. Rejects unauthenticated requests. Attaches `userId` to request context. | SYS-1, SYS-7 |
| **RBAC Middleware** | Loads user memberships and permissions. Checks if the user has the required permission for the requested action. Denies with 403 if not. | SYS-3 |
| **Tenant Context** | Resolves the active `organizationId` from the request (URL param, header, or session). Attaches it to the request context. All downstream queries use this. | SYS-5 |
| **Rate Limiter** | Enforces per-org and per-user request limits from system config. | SYS-9 |
| **Audit Middleware** | After the handler completes, logs the action (actor, action, resource, before/after state) to the audit log. Runs on all state-changing requests. | SYS-12 |

---

### Platform Administration Modules

| Module | Routes | Responsibility | System Use Cases |
| --- | --- | --- | --- |
| **Admin Module** | `/api/admin/*` | Superadmin operations: tenant listing, platform health, support tools, impersonation. | SYS-1, SYS-5 |
| **System Config Module** | `/api/admin/config/*` | Feature flags, rate limits, default settings, maintenance windows. | SYS-9 |

```mermaid
graph LR
    SUPER[Superadmin] --> ADMIN_API["/api/admin/*"]
    ADMIN_API --> ORG_LIST[List/Manage Orgs]
    ADMIN_API --> HEALTH[Platform Health]
    ADMIN_API --> CONFIG[System Config]
    ADMIN_API --> REG_MGMT[Registry Management]
```

---

### Tenant Lifecycle Modules

These modules implement the multi-tenant architecture and handle SYS-5 through SYS-7.

| Module | Routes | Responsibility | System Use Cases |
| --- | --- | --- | --- |
| **Organization Module** | `/api/orgs/*` | CRUD for organizations. Provisions tenant with defaults, billing account, and default team. | SYS-5 |
| **Team Module** | `/api/orgs/:orgId/teams/*` | CRUD for teams within an org. Validates name uniqueness, enforces tier limits. | SYS-6 |
| **Membership Module** | `/api/orgs/:orgId/members/*` | Manages user-org and user-team memberships. Role assignment and removal. | SYS-3, SYS-7 |
| **Invite Module** | `/api/invites/*` | Creates invites with secure tokens. Handles acceptance flow (new user → registration, existing user → membership). | SYS-7 |

```mermaid
sequenceDiagram
    participant SA as Superadmin
    participant ORG as Organization Module
    participant TEAM as Team Module
    participant INVITE as Invite Module
    participant MEMBER as Membership Module
    participant DB as MongoDB

    SA->>ORG: Create organization (name, slug, tier, admin email)
    ORG->>DB: Insert organization document
    ORG->>DB: Insert billing account
    ORG->>TEAM: Create default "General" team
    TEAM->>DB: Insert team document

    alt Admin email is existing user
        ORG->>MEMBER: Create org_admin membership
        MEMBER->>DB: Insert membership document
    else Admin email is new
        ORG->>INVITE: Create invite (org_admin role)
        INVITE->>DB: Insert invite with token
        INVITE-->>SA: Send invite email
    end

    ORG->>DB: Write audit log
```

---

### Core Domain Modules

These implement the primary product features from Tier 1 onward.

| Module | Routes | Responsibility | System Use Cases |
| --- | --- | --- | --- |
| **Project Module** | `/api/orgs/:orgId/teams/:teamId/projects/*` | CRUD for projects within teams. Scopes presets, datasets, evaluations. | SYS-8 |
| **Preset Module** | `/api/orgs/:orgId/presets/*` | CRUD for **scenario presets**; progressive scenario-based matching against the registry; manages **candidate model selections**, optional canonical dataset link, and **final model selections** (promote accepted evaluations as validated selections). | — (Tier 1) |
| **Dataset Module** | `/api/orgs/:orgId/datasets/*` | Upload, version, validate golden datasets. **Golden synthesis** (`/synthesis-jobs`, `/documents`) generates draft rows from files or pasted contexts, then commit creates a dataset. | — (Tier 1; UC-1.6, UC-1.12) |
| **Evaluation Module** | `/api/orgs/:orgId/evaluations/*`, `/api/internal/evaluations/*` | Creates evaluations from a scenario preset (candidate source = `model selection`, `all_matching_scenario`, or `manual`), **enqueues** runs (202 + `runId`), accepts Execution Plane **callbacks**, stores per-sample results and three-tier recommendations. Does not run inference in-process. | — (Tier 1) |
| **Model Registry Module** | `/api/models/*`, `/api/providers/*` | Browse, filter, search the global model registry; powers scenario-preset matching and new-model watch. Superadmin: add/update/deprecate. | SYS-4 |
| **Recommendation Engine** | Internal (called by Evaluation and Preset modules) | Generates three-tier recommendations (Performance, Budget, Balanced) over a scenario candidate set — from evaluation results when available, or from scenario preset-to-registry matching as the initial answer. Accepted recommendations can be promoted to the preset's final model list. | — (Tier 1) |

```mermaid
graph TB
    subgraph "Core Domain — Data Ownership"
        PROJECT[Project Module] --> PRESET_DATA[("presets
        (scenario + model selection + finalModelSelections)")]
        PROJECT --> DATASET_DATA[("goldenDatasets")]
        PROJECT --> EVAL_DATA[("evaluations")]
        PROJECT --> RESULT_DATA[("evaluationResults")]

        REGISTRY[Registry Module] --> MODEL_DATA[("stagedModels")]
        REGISTRY --> PROVIDER_DATA[("providers")]
    end

    PRESET_DATA -.->|scenario-matched against| MODEL_DATA
    EVAL_DATA -.->|uses| DATASET_DATA
    EVAL_DATA -.->|scored against| MODEL_DATA
    EVAL_DATA -.->|accepted → final selection| PRESET_DATA
```

---

### Governance & Finance Modules

| Module | Routes | Responsibility | System Use Cases |
| --- | --- | --- | --- |
| **Compliance Module** | `/api/orgs/:orgId/compliance/*` | Compliance policy CRUD, data residency filtering, compliance dashboard data. | — (Tier 3) |
| **Drift Module** | `/api/orgs/:orgId/drift/*` | **Drift / new-model watch** for selected evaluations and final scenario model selections. Configuration, thresholds, alert lifecycle (economic, pricing, capability, deprecation, terms, workload, new_model). Evaluation-aware re-evaluate uses preset canonical dataset when available. | — (Tier 2) |
| **Billing Module** | `/api/orgs/:orgId/billing/*`, `/api/admin/billing/*` | Subscription management, usage tracking, tier enforcement, credits, drift add-on, Stripe integration. | SYS-10 |
| **Report Module** | `/api/orgs/:orgId/reports/*` | Async PDF/CSV generation: decision audit, compliance conformity, cost impact, evaluation reports. | — (Tier 2/3) |

---

### Integration Modules

| Module | Routes | Responsibility | System Use Cases |
| --- | --- | --- | --- |
| **API Key Module** | `/api/orgs/:orgId/api-keys/*` | CRUD for API keys. Hash-based storage, permission scoping, expiry. | SYS-11 |
| **Webhook Module** | `/api/orgs/:orgId/webhooks/*` | Manages webhook endpoints, event routing, retry logic. | — (Tier 2/3) |
| **Notification Module** | Internal | Routes alerts to correct channels (in-app, email, Slack, Jira, webhook). | — (Tier 2/3) |

---

## Background Worker — Component Overview

```mermaid
graph TB
    subgraph "Background Worker"
        DISPATCHER[Job Dispatcher]

        EVAL_ORCH[Eval orchestration job]
        DRIFT_SCAN[Drift Scanner]
        REG_REFRESH[Registry Refresher]
        ALERT_SEND[Alert Sender]
        REPORT_GEN[Report Generator]
        CLEANUP[Cleanup Jobs]
    end

    QUEUE[(BullMQ / Redis)] --> DISPATCHER
    DISPATCHER --> EVAL_ORCH
    DISPATCHER --> DRIFT_SCAN
    DISPATCHER --> REG_REFRESH
    DISPATCHER --> ALERT_SEND
    DISPATCHER --> REPORT_GEN
    DISPATCHER --> CLEANUP

    EVAL_ORCH --> EXEC_PLANE[Execution Plane HTTP]
    EXEC_PLANE --> AI_API[AI Provider APIs]
    EVAL_ORCH --> DB[(MongoDB)]
    DRIFT_SCAN --> DB
    REG_REFRESH --> DB
    ALERT_SEND --> EMAIL[Email Service]
    ALERT_SEND --> SLACK[Slack / Webhooks]
    REPORT_GEN --> FILES[(File Storage)]
    CLEANUP --> DB
```

| Worker Job | Trigger | What It Does |
| --- | --- | --- |
| **Eval orchestration** | API enqueues after `POST .../evaluations/:id/run` | Builds **`EvalRunRequest`**, POSTs to Execution Plane **`/internal/eval/run`**. Does **not** call provider APIs directly; final scoring/recommendations arrive via **`/api/internal/.../result`** callback. |
| **Drift / new-model Scanner** | Scheduled (cron) or triggered by registry update | Compares current registry state, newly released scenario-matching models, and recent re-evaluation scores against **watched evaluations and final model selections** on scenario presets. Creates alerts when thresholds are breached (economic, pricing, capability, deprecation, terms, workload, new_model). |
| **Registry Refresher** | Scheduled (daily/weekly) | Scrapes provider pricing pages and benchmark sources. Flags changes for Superadmin review. |
| **Alert Sender** | Triggered by drift/new-model alerts, evaluation completion, billing events | Delivers notifications to configured channels (email, Slack, Jira, webhooks). |
| **Report Generator** | API enqueues after report request | Generates PDF/CSV reports asynchronously. Stores in file storage. Notifies requester when ready. |
| **Cleanup Jobs** | Scheduled | Expires invites (TTL), archives old audit logs, prunes orphaned files. |

---

## Module Dependency Rules

1. **Middleware modules** have no business logic dependencies — they depend only on the database and cache.
2. **Tenant Lifecycle modules** depend on each other in order: Organization → Team → Membership/Invite.
3. **Core Domain modules** depend on Tenant Lifecycle (they require orgId/teamId context) and on the Registry module.
4. **Governance modules** depend on Core Domain (compliance filters scenario presets; drift/new-model watches selected evaluations and final model selections on scenario presets).
5. **Integration modules** are leaf nodes — they are called by other modules but don't call back.
6. **Background Worker jobs** read from and write to the same database as the API layer. They share repository code but not route handlers.
7. **No circular dependencies.** If Module A depends on Module B, Module B must not depend on Module A.
