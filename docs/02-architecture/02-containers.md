# WiseStackAI — C4 Level 2: Container Diagram

The container diagram zooms into WiseStackAI and shows the major deployable units — the web application, API layer, database, background workers, and how they connect to each other and external systems.

**Tech stack:** Astro (SSR + API routes), Svelte 5 (client components), Better Auth, MongoDB, Node.js runtime.

**Source documents:** [use-cases-system.md](../00-platform/use-cases-system.md), [multi-tenant-arch.md](../architecture/multi-tenant-arch.md)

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
        Container(worker, "Background Worker", "Node.js", "Async jobs: evaluation execution, drift detection, registry refresh, alert delivery, report generation.")
        Container(db, "Database", "MongoDB", "All application data: users, orgs, teams, memberships, presets, datasets, evaluations, audit logs. Shared database with tenant isolation via organizationId.")
        Container(filestore, "File Storage", "S3-compatible / Local FS", "Golden dataset files, exported reports, uploaded documents.")
        Container(cache, "Cache", "Redis (optional)", "Session cache, permission cache, rate limiting counters, feature flag cache.")
    }

    System_Ext(aiproviders, "AI Provider APIs", "Model inference for evaluations")
    System_Ext(stripe, "Stripe", "Billing and subscriptions")
    System_Ext(email, "Email Service", "Transactional email")
    System_Ext(idp, "Identity Providers", "OAuth/OIDC/SAML")
    System_Ext(integrations, "Customer Integrations", "Slack, Jira, Webhooks")

    Rel(user, webapp, "Uses", "HTTPS")
    Rel(webapp, api, "Calls", "Internal (same process)")
    Rel(api, auth, "Delegates auth", "Internal")
    Rel(api, db, "Reads/writes", "MongoDB protocol")
    Rel(api, filestore, "Stores/retrieves files", "S3 API or FS")
    Rel(api, cache, "Reads/writes", "Redis protocol")
    Rel(api, worker, "Enqueues jobs", "Job queue")
    Rel(worker, db, "Reads/writes", "MongoDB protocol")
    Rel(worker, aiproviders, "Executes evaluations", "HTTPS")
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
| **Key pages** | Dashboard, Model Registry, Preset Builder, Evaluation Runner, Reports, Admin Console |
| **Runs as** | Part of the Astro monolith process |

The web application renders pages server-side for performance and SEO, then hydrates Svelte 5 components for interactive features (evaluation configuration, filter builders, comparison views, real-time dashboards).

### API Layer (Astro API Routes)

| Attribute | Detail |
| --- | --- |
| **Technology** | Astro API routes (`src/pages/api/`), Node.js runtime |
| **Responsibility** | All business logic, CRUD operations, authorization enforcement, request validation |
| **Key route groups** | `/api/auth/*`, `/api/orgs/*`, `/api/teams/*`, `/api/projects/*`, `/api/presets/*`, `/api/datasets/*`, `/api/evaluations/*`, `/api/models/*`, `/api/admin/*`, `/api/billing/*` |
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
| **Technology** | Node.js process (separate from Astro, or using a job queue library) |
| **Responsibility** | Long-running and scheduled tasks that should not block API responses |
| **Key jobs** | Evaluation execution (calling AI provider APIs), drift detection (registry scans), alert delivery (email, Slack, webhooks), report generation (PDF/CSV), registry refresh (pricing scrape), invite expiry cleanup |
| **Runs as** | Separate Node.js process or serverless functions |

Jobs are enqueued by the API layer and processed asynchronously. Failed jobs are retried with exponential backoff. Job status is tracked in MongoDB.

### Database (MongoDB)

| Attribute | Detail |
| --- | --- |
| **Technology** | MongoDB (Atlas in production, local for development) |
| **Responsibility** | All persistent application state |
| **Tenant isolation** | Shared database, strict `organizationId` filtering on every query |
| **Key collections** | 20+ collections (see [use-cases-system.md SYS-2](../00-platform/use-cases-system.md#sys-2-initialize-database-schema--indexes)) |

Indexes are designed upfront for primary query patterns. TTL indexes handle invite expiry. Audit logs are append-only.

### File Storage

| Attribute | Detail |
| --- | --- |
| **Technology** | S3-compatible object storage (production), local filesystem (development) |
| **Responsibility** | Golden dataset files, exported reports (PDF/CSV), large evaluation outputs |
| **Access** | Pre-signed URLs for uploads/downloads. Files are scoped to `organizationId/teamId/projectId`. |

### Cache (Optional)

| Attribute | Detail |
| --- | --- |
| **Technology** | Redis |
| **Responsibility** | Session caching, RBAC permission caching, rate limiting, feature flag caching |
| **Deployment** | Optional for MVP. Can use in-memory caching initially. |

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
    participant Queue as Job Queue
    participant Worker as Background Worker
    participant AI as AI Provider API

    Engineer->>API: POST /api/evaluations (preset, dataset, models)
    API->>DB: Validate preset, dataset, permissions
    API->>DB: Create evaluation record (status: queued)
    API->>Queue: Enqueue evaluation job
    API-->>Engineer: 202 Accepted (evaluation ID)

    Worker->>Queue: Dequeue job
    Worker->>DB: Load evaluation config + dataset samples

    loop For each model x each sample
        Worker->>AI: Send prompt (inference request)
        AI-->>Worker: Model response
        Worker->>DB: Store per-sample result
    end

    Worker->>DB: Score results against ground truth
    Worker->>DB: Generate three-tier recommendations
    Worker->>DB: Update evaluation (status: complete)
    Worker->>DB: Write audit log entry
```

---

## Container-to-System Use Case Mapping

| Container | System Use Cases Handled |
| --- | --- |
| Web Application | UI for all SYS-5 through SYS-11 (org/team/project/user management) |
| API Layer | SYS-5 (Provision Org), SYS-6 (Create Team), SYS-7 (Invite User), SYS-8 (Create Project), SYS-9 (System Settings), SYS-11 (API Keys) |
| Auth Service | SYS-1 (Bootstrap Superadmin — initial user creation), SYS-7 (registration/login flow) |
| Background Worker | SYS-4 (Registry refresh/scrape), SYS-12 (async audit log writes), drift detection, evaluation execution |
| Database | SYS-2 (Schema & Indexes — all collections), SYS-3 (RBAC seed data), SYS-4 (Registry data) |
| File Storage | SYS-8 related (golden dataset files within projects) |
| Cache | SYS-3 related (permission caching for RBAC performance) |
