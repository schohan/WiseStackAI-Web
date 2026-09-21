# Architecture

Single-page view of WiseStackAI. Matches the C4 docs: Control Plane in this repo, evaluations in the Execution Plane, MongoDB for state.

**Detail:** [system context](./01-system-context.md) · [containers](./02-containers.md) · [components](./03-components.md) · [infrastructure](./04-infrastructure.md) · [eval pipeline](./05-eval-pipeline.md)

---

## Runtime architecture

Control Plane (this repo) owns auth, tenancy, persistence, and orchestration. Custom evaluations run in the Execution Plane (`wisestackai-api`). That service does not write MongoDB; it posts status, traces, and results back to Control Plane callbacks.

```mermaid
graph TB
    USERS[Users]

    subgraph CP["Control Plane — this repo"]
        WEB["Astro SSR + Svelte 5"]
        API["API routes<br/>Better Auth · RBAC"]
        WORKER["Background worker"]
        WEB --> API
        API -->|enqueue jobs| WORKER
    end

    subgraph DATA["Data"]
        MONGO[(MongoDB)]
        REDIS[(Redis / BullMQ)]
        FILES[(Object storage)]
    end

    subgraph EP["Execution Plane — wisestackai-api"]
        PY["Python FastAPI"]
        SB["Docker sandbox"]
        PY --> SB
    end

    subgraph EXT["External systems"]
        AI["AI provider APIs"]
        STRIPE[Stripe]
        IDP["Identity providers"]
        EMAIL[Email]
        INT["Slack / webhooks"]
    end

    USERS -->|HTTPS| WEB
    API --> MONGO
    API --> REDIS
    API --> FILES
    API --> STRIPE
    API --> IDP
    WORKER --> MONGO
    WORKER --> REDIS
    WORKER -->|POST /internal/eval/run| PY
    PY -->|status / trace / result| API
    PY --> AI
    WORKER --> EMAIL
    WORKER --> INT
```

Hard rules: the browser never calls the Execution Plane; the Astro process does not run inference; the Python services do not write product data stores. Contracts live in `contracts/`.

---

## Product workflow

Teams define a scenario once, evaluate candidates on a golden dataset, promote a final model, then watch for drift and newly released matches.

```mermaid
graph LR
    REG[Model registry] --> PRESET[Scenario preset]
    PRESET --> CAND[Candidate selection]
    DS[Golden dataset] --> EVAL[Evaluation]
    CAND --> EVAL
    EVAL --> REC["Recommendations<br/>Performance · Budget · Balanced"]
    REC --> FINAL[Final model selection]
    FINAL --> WATCH["Drift / new-model watch"]
    WATCH -.->|re-evaluate| EVAL
```

---

## Who uses the platform

```mermaid
graph TB
    subgraph Internal
        SA[Superadmin]
    end

    subgraph Customer
        OA[Org admin]
        ENG[AI / ML engineer]
        LEAD[Engineering leader]
        PL[Platform lead]
        FIN[Finance]
    end

    APP[WiseStackAI]

    SA -->|tenants, registry, health| APP
    OA -->|users, billing, SSO| APP
    ENG -->|presets, datasets, evals| APP
    LEAD -->|dashboards, approvals, reports| APP
    PL -->|guardrails, watches, integrations| APP
    FIN -->|TCO, forecasts| APP
```

---

## Module groups

Requests hit middleware first, then a module group. Groups depend downward only; no circular imports. See [components](./03-components.md).

| Layer | Modules |
| --- | --- |
| Middleware | Auth, RBAC, tenant context, rate limiter, audit |
| Platform admin | Admin, system config |
| Tenant lifecycle | Organization, team, membership, invite |
| Core domain | Project, preset, dataset, evaluation, model registry, recommendation engine |
| Governance and finance | Compliance, drift, billing, report |
| Integration | API key, webhook, notification |

---

## Storage

| Store | Role |
| --- | --- |
| MongoDB | All application state. Shared database; every tenant-scoped query includes `organizationId`. |
| Redis | BullMQ queues for evaluations and other async jobs; optional session, permission, and rate-limit caches. |
| Object storage | Golden datasets, exported reports, large evaluation artifacts. |
