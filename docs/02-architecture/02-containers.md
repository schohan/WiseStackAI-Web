# WiseStackAI — C4 Level 2: Container Diagram

The container diagram zooms into WiseStackAI and shows the major deployable units — the web application, API layer, database, background workers, and how they connect to each other and external systems.

**Tech stack:** Astro (SSR + API routes), Svelte 5 (client components), Better Auth, MongoDB, Node.js runtime.

**Source documents:** [system-use-cases.md](../00-product/system-use-cases.md), [05-eval-pipeline.md](./05-eval-pipeline.md) (evaluation boundary). See also [tasks/eval-implementation-plan.md](../../tasks/eval-implementation-plan.md).

---

## Container Diagram

```mermaid
C4Container
    title WiseStackAI — Container Diagram

    Person(user, "Platform User", "Any authenticated user (Superadmin, Org Admin, Engineer, Leader, etc.)")

    System_Boundary(platform, "WiseStackAI Platform") {
        Container(webapp, "Web Application", "Astro SSR + Svelte 5", "Server-rendered pages and interactive client components. Handles routing, layout, and client-side state.")
        Container(api, "API Layer", "Astro API Routes (Node.js)", "REST endpoints for auth, CRUD, evaluations, recommendations, and all business logic. Runs in the same Astro process.")
        Container(auth, "Auth Service", "Better Auth", "Email/password + social OAuth (Google, GitHub, X). Session management, token lifecycle. Embedded in the API layer.")
        Container(worker, "Background Worker", "Node.js + BullMQ consumer", "Async jobs: eval orchestration (dispatch to Execution Plane), drift/new-model watches, registry refresh, alert delivery, report generation.")
        Container(db, "Database", "MongoDB", "All application data: users, orgs, teams, memberships, scenario presets, model selections, final model selections, datasets, evaluations, audit logs. Shared database with tenant isolation via organizationId.")
        Container(filestore, "File Storage", "S3-compatible / Local FS", "Golden dataset files, exported reports, uploaded documents.")
        Container(cache, "Redis", "BullMQ job queues for evaluations; optional session/permission/rate-limit caches.")
    }

    System_Ext(execplane, "Execution Plane + Sandbox", "Python / Docker (separate repo)", "Runs eval workloads: inference, tool/sandbox steps, trace emission. Stateless; persists via Control Plane callbacks.")
    System_Ext(aiproviders, "AI Provider APIs", "Model inference (invoked from Execution Plane during eval)")
    System_Ext(stripe, "Stripe", "Billing and subscriptions")
    System_Ext(email, "Email Service", "Transactional email")
    System_Ext(idp, "Identity Providers", "OAuth/OIDC/SAML")
    System_Ext(integrations, "Customer Integrations", "Slack, Jira, Webhooks")

    Rel(user, webapp, "Uses", "HTTPS")
    Rel(webapp, api, "Calls", "Internal (same process)")
    Rel(api, auth, "Delegates auth", "Internal")
    Rel(api, db, "Reads/writes", "MongoDB protocol")
    Rel(api, filestore, "Stores/retrieves files", "S3 API or FS")
    Rel(api, cache, "Queue + optional cache", "Redis protocol")
    Rel(api, worker, "Enqueues jobs", "BullMQ / Redis")
    Rel(worker, cache, "Consumes jobs", "BullMQ / Redis")
    Rel(worker, db, "Reads/writes", "MongoDB protocol")
    Rel(worker, execplane, "POST eval run / cancel", "HTTPS")
    Rel(execplane, api, "Status, trace, result callbacks", "HTTPS")
    Rel(execplane, aiproviders, "Inference during eval", "HTTPS")
    Rel(worker, email, "Sends notifications", "SMTP/API")
    Rel(worker, integrations, "Delivers events", "HTTPS")
    Rel(api, stripe, "Manages subscriptions", "HTTPS")
    Rel(auth, idp, "Authenticates", "HTTPS")
```

---

## Container Descriptions

### Web Application (Astro SSR + Svelte 5)

| Attribute | Detail |
| --- | --- |
| **Technology** | Astro with SSR adapter (Node.js), Svelte 5 for interactive components |
| **Responsibility** | Server-rendered pages, client-side interactivity, routing, layout |
| **Key pages** | Dashboard, Scenario Discovery, Model Registry, Scenario Preset Builder (model selection + final model list), Evaluation Runner, Drift / New-Model Watch, TCO & FinOps (T2), Compliance Dashboard (T3), Decision History, Reports, Admin Console |
| **Runs as** | Part of the Astro monolith process |

The web application renders pages server-side for performance and SEO, then hydrates Svelte 5 components for interactive features (progressive scenario discovery, model selection controls, evaluation configuration, three-tier recommendation views, final model promotion, drift/new-model alerts, real-time dashboards).

### API Layer (Astro API Routes)

| Attribute | Detail |
| --- | --- |
| **Technology** | Astro API routes (`src/pages/api/`), Node.js runtime |
| **Responsibility** | All business logic, CRUD operations, authorization enforcement, request validation |
| **Key route groups** | `/api/auth/*`, `/api/admin/*`, `/api/models/*`, `/api/providers/*`, `/api/orgs/:orgId/*` (teams, members, invites, projects, presets, datasets, evaluations, recommendations, drift, compliance, reports, billing, api-keys, webhooks), `/api/internal/evaluations/:runId/*` (Execution Plane callbacks) |
| **Runs as** | Same Astro process as the web application |

Every API request passes through auth middleware (session validation) and RBAC middleware (permission check against memberships). All tenant-scoped queries include `organizationId`.

### Auth Service (Better Auth)

| Attribute | Detail |
| --- | --- |
| **Technology** | Better Auth library with MongoDB adapter |
| **Responsibility** | User registration, login, session management, social OAuth, token lifecycle |
| **Providers** | Email/password, Google, GitHub, X (Twitter). Enterprise: SAML/OIDC via customer IdP. |
| **Runs as** | Embedded in the API layer at `/api/auth/*` |

Better Auth manages its own collections (`user`, `session`, `account`, `verification`) within the same MongoDB instance. The application's `users` collection extends Better Auth's user model with platform-specific fields.

### Background Worker

| Attribute | Detail |
| --- | --- |
| **Technology** | Node.js process (separate from Astro); **BullMQ** consumer backed by **Redis** for evaluation jobs |
| **Responsibility** | Long-running and scheduled tasks that should not block API responses |
| **Key jobs** | **Evaluation orchestration** (dequeue → HTTP dispatch to **Execution Plane** in `wisestackai-api`; results via callbacks to Astro internal routes); scheduled **drift / new-model watch** scans of selected evaluations and final scenario model selections; alert delivery; report generation; registry refresh; invite expiry cleanup |
| **Runs as** | Separate Node.js process (e.g. `scripts/eval-worker.ts`) |

Jobs are enqueued by the API layer and processed asynchronously. Failed jobs are retried with exponential backoff. Evaluation **run** state lives in MongoDB; the worker does not run model inference in-process for custom evaluations (see [05-eval-pipeline.md](./05-eval-pipeline.md)).

### Database (MongoDB)

| Attribute | Detail |
| --- | --- |
| **Technology** | MongoDB (Atlas in production, local for development) |
| **Responsibility** | All persistent application state |
| **Tenant isolation** | Shared database, strict `organizationId` filtering on every query |
| **Key collections** | 20+ collections (see [system-use-cases.md SYS-2](../00-product/system-use-cases.md#sys-2-initialize-database-schema--indexes)) |

Indexes are designed upfront for primary query patterns. TTL indexes handle invite expiry. Audit logs are append-only.

### File Storage

| Attribute | Detail |
| --- | --- |
| **Technology** | S3-compatible object storage (production), local filesystem (development) |
| **Responsibility** | Golden dataset files, exported reports (PDF/CSV), large evaluation outputs |
| **Access** | Pre-signed URLs for uploads/downloads. Files are scoped to `organizationId/teamId/projectId`. |

### Redis

| Attribute | Detail |
| --- | --- |
| **Technology** | Redis |
| **Responsibility** | **Required** for BullMQ evaluation queues in the target architecture; also usable for session cache, RBAC permission cache, rate limiting, feature flags |
| **Deployment** | Local via `infra/docker-compose` for dev; managed Redis in production |

---

## Data Flow: Request Lifecycle

```mermaid
sequenceDiagram
    actor User
    participant Browser
    participant Astro as Astro SSR + API
    participant Auth as Better Auth
    participant RBAC as RBAC Middleware
    participant DB as MongoDB
    participant Cache as Cache (Redis)

    User->>Browser: Navigate / interact
    Browser->>Astro: HTTPS request

    alt Page request
        Astro->>Auth: Validate session cookie
        Auth->>DB: Lookup session
        Auth-->>Astro: Session + user
        Astro->>DB: Fetch page data (with orgId filter)
        Astro-->>Browser: SSR HTML + hydrated Svelte
    else API request
        Astro->>Auth: Validate session / API key
        Auth->>DB: Lookup session or key
        Auth-->>Astro: Authenticated identity
        Astro->>RBAC: Check permission(userId, orgId, action)
        RBAC->>Cache: Check cached permissions
        alt Cache miss
            RBAC->>DB: Load memberships + role permissions
            RBAC->>Cache: Store permissions
        end
        RBAC-->>Astro: Allow / Deny
        Astro->>DB: Execute business logic (orgId-scoped)
        Astro-->>Browser: JSON response
    end
```

---

## Data Flow: Evaluation Execution

```mermaid
sequenceDiagram
    actor Engineer
    participant API as API Layer
    participant DB as MongoDB
    participant Queue as BullMQ / Redis
    participant Worker as Eval worker
    participant EP as Execution Plane (Python)
    participant CB as Internal callbacks (/api/internal/...)

    Engineer->>API: POST .../evaluations/:id/run
    API->>DB: Validate credits, preset, dataset, permissions
    API->>DB: Set evaluation status queued; allocate runId
    API->>Queue: Enqueue EvalRunRequest job
    API-->>Engineer: 202 Accepted (runId)

    Worker->>Queue: Dequeue job
    Worker->>DB: Load evaluation config
    Worker->>EP: POST /internal/eval/run (EvalRunRequest)

    EP-->>CB: ExecutionStatusUpdate (running, progress, ...)
    CB->>DB: Persist status / progress

    EP-->>CB: Trace batches (optional; Phase C+)
    CB->>DB: Persist trace metadata (when enabled)

    EP-->>CB: EvaluationResult (final; idempotent)
    CB->>DB: Persist results + recommendations; completed / failed

    Note over EP: Inference and sandbox runs stay inside Execution Plane and Sandbox (separate repo).
```

---

## Container-to-System Use Case Mapping

| Container | System Use Cases Handled |
| --- | --- |
| Web Application | UI for all SYS-5 through SYS-11 (org/team/project/user management); end-user surfaces for scenario discovery, presets/model-selections/final-model lists, evaluations, recommendations, drift/new-model alerts, FinOps and compliance dashboards |
| API Layer | SYS-5 (Provision Org), SYS-6 (Create Team), SYS-7 (Invite User), SYS-8 (Create Project), SYS-9 (System Settings), SYS-11 (API Keys); all Tier 1–3 product CRUD and orchestration endpoints |
| Auth Service | SYS-1 (Bootstrap Superadmin — initial user creation), SYS-7 (registration/login flow) |
| Background Worker | SYS-4 (Registry refresh/scrape), SYS-12 (async audit log writes), scheduled drift/new-model watch scans, **evaluation orchestration** (BullMQ → Execution Plane), report generation |
| Execution Plane (external) | Model inference and sandbox execution for evaluations; callbacks into API Layer |
| Database | SYS-2 (Schema & Indexes — all collections), SYS-3 (RBAC seed data), SYS-4 (Registry data) |
| File Storage | SYS-8 related (golden dataset files within projects); generated reports |
| Cache | SYS-3 related (permission caching for RBAC performance); BullMQ queue backbone for evaluations |
