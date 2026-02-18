# WiseStackAI — Infrastructure & Deployment

This document covers the deployment architecture, environment strategy, and infrastructure topology. It separates what runs where from the application logic described in the container and component diagrams.

**Source documents:** [use-cases-system.md](../00-platform/use-cases-system.md), [02-containers.md](./02-containers.md)

---

## Deployment Overview

```mermaid
graph TB
    subgraph "CDN / Edge"
        CDN[CDN - Static Assets]
    end

    subgraph "Compute"
        ASTRO[Astro App<br/>SSR + API Routes<br/>Node.js]
        WORKER[Background Worker<br/>Node.js]
    end

    subgraph "Data"
        MONGO[(MongoDB Atlas)]
        REDIS[(Redis)]
        S3[(S3-Compatible<br/>Object Storage)]
    end

    subgraph "External Services"
        STRIPE[Stripe]
        EMAIL[Email Service]
        IDP[OAuth Providers]
        AI[AI Provider APIs]
    end

    USERS[Users] --> CDN
    CDN --> ASTRO
    ASTRO --> MONGO
    ASTRO --> REDIS
    ASTRO --> S3
    ASTRO --> STRIPE
    ASTRO --> IDP
    WORKER --> MONGO
    WORKER --> REDIS
    WORKER --> S3
    WORKER --> EMAIL
    WORKER --> AI
```

---

## Environment Strategy

| Environment | Purpose | Infrastructure | Database |
| --- | --- | --- | --- |
| **Local** | Developer workstation | Astro dev server, local MongoDB, local Redis (optional) | `mongodb://localhost:27017/aistackpilot` |
| **Test** | Automated tests (CI) | Ephemeral containers | In-memory MongoDB (mongod) or testcontainers |
| **Staging** | Pre-production validation | Same topology as production, smaller instances | Dedicated MongoDB Atlas cluster (staging) |
| **Production** | Live customer traffic | Full topology (see below) | MongoDB Atlas (dedicated cluster, M10+) |

---

## Production Topology

```mermaid
graph TB
    subgraph "Internet"
        USER[Users / Browsers]
    end

    subgraph "Edge Layer"
        DNS[DNS - Cloudflare/Route53]
        CDN_EDGE[CDN<br/>Static assets, caching]
        WAF[WAF<br/>DDoS protection, bot filtering]
    end

    subgraph "Load Balancing"
        LB[Load Balancer<br/>HTTPS termination]
    end

    subgraph "Compute — App Tier"
        APP1[Astro Instance 1<br/>SSR + API]
        APP2[Astro Instance 2<br/>SSR + API]
        APPN[Astro Instance N<br/>SSR + API]
    end

    subgraph "Compute — Worker Tier"
        W1[Worker Instance 1]
        W2[Worker Instance 2]
    end

    subgraph "Data Tier"
        MONGO_PRIMARY[(MongoDB Primary)]
        MONGO_SECONDARY1[(MongoDB Secondary)]
        MONGO_SECONDARY2[(MongoDB Secondary)]
        REDIS_CACHE[(Redis<br/>Sessions + Cache)]
        S3_STORE[(S3 Object Storage<br/>Datasets + Reports)]
    end

    USER --> DNS
    DNS --> CDN_EDGE
    CDN_EDGE --> WAF
    WAF --> LB
    LB --> APP1
    LB --> APP2
    LB --> APPN

    APP1 --> MONGO_PRIMARY
    APP2 --> MONGO_PRIMARY
    APPN --> MONGO_PRIMARY
    MONGO_PRIMARY --> MONGO_SECONDARY1
    MONGO_PRIMARY --> MONGO_SECONDARY2

    APP1 --> REDIS_CACHE
    APP2 --> REDIS_CACHE

    APP1 --> S3_STORE

    W1 --> MONGO_PRIMARY
    W2 --> MONGO_PRIMARY
    W1 --> REDIS_CACHE
    W1 --> S3_STORE
```

---

## Infrastructure Components

### Compute

| Component | Technology | Scaling | Notes |
| --- | --- | --- | --- |
| **Astro App** | Node.js (Astro SSR adapter) | Horizontal (2+ instances behind LB) | Stateless — all state is in MongoDB/Redis. Any instance can serve any request. |
| **Background Worker** | Node.js | Horizontal (add instances for throughput) | Processes jobs from a shared queue. Concurrency controlled per instance. |

The Astro app and worker share the same codebase (monorepo) but run as separate processes. The worker imports service and repository modules but not route handlers.

### Data

| Component | Technology | Configuration | Notes |
| --- | --- | --- | --- |
| **MongoDB** | MongoDB Atlas (M10+ for production) | 3-node replica set, read preference: primaryPreferred | Shared database with `organizationId` isolation. Sharding by `organizationId` when needed. |
| **Redis** | Redis (ElastiCache / Upstash / self-hosted) | Single instance or cluster | Sessions, RBAC permission cache, rate limiting, feature flag cache. Not the source of truth — all data reconstructable from MongoDB. |
| **S3 Object Storage** | AWS S3 / Cloudflare R2 / MinIO | Per-org bucket prefixes | Golden datasets, exported reports, evaluation artifacts. Access via pre-signed URLs. |

### Edge / Networking

| Component | Technology | Purpose |
| --- | --- | --- |
| **DNS** | Cloudflare / Route53 | Domain resolution, geographic routing |
| **CDN** | Cloudflare / CloudFront | Static asset caching (JS, CSS, images), edge caching for public pages |
| **WAF** | Cloudflare / AWS WAF | DDoS protection, bot filtering, IP reputation |
| **Load Balancer** | Application LB (ALB / Cloudflare LB) | HTTPS termination, request routing, health checks |

---

## Deployment Pipeline

```mermaid
graph LR
    DEV[Developer] --> GIT[Git Push]
    GIT --> CI[CI Pipeline<br/>GitHub Actions]

    CI --> LINT[Lint + Type Check]
    CI --> TEST[Unit + Integration Tests]
    CI --> BUILD[Build Astro App]

    BUILD --> STAGING_DEPLOY[Deploy to Staging]
    STAGING_DEPLOY --> SMOKE[Smoke Tests]
    SMOKE --> PROD_DEPLOY[Deploy to Production<br/>Rolling Update]

    PROD_DEPLOY --> MIGRATE[Run DB Migrations]
    MIGRATE --> SEED[Run Seed Scripts<br/>Idempotent]
    SEED --> HEALTH[Health Check]
```

| Step | What Happens |
| --- | --- |
| **Lint + Type Check** | ESLint, Svelte check, TypeScript strict mode |
| **Unit + Integration Tests** | Vitest for unit tests, test containers for MongoDB integration tests |
| **Build** | `astro build` — produces Node.js SSR bundle |
| **Deploy to Staging** | Deploy to staging environment, run against staging database |
| **Smoke Tests** | Automated health checks, critical path tests (auth, org creation) |
| **Deploy to Production** | Rolling update — zero downtime. Old instances drain, new instances start. |
| **DB Migrations** | Forward-only, idempotent migration scripts (SYS-2). Run before new code receives traffic. |
| **Seed Scripts** | Idempotent seed for RBAC roles/permissions (SYS-3), system config (SYS-9). |
| **Health Check** | Verify app responds, database connected, external services reachable. |

---

## Bootstrapping Sequence (First Deploy)

This maps directly to the system use case dependency chain from [use-cases-system.md](../00-platform/use-cases-system.md).

```mermaid
graph TD
    DEPLOY[Deploy Application] --> MIGRATE[SYS-2: Run Migrations<br/>Create collections + indexes]
    MIGRATE --> SEED_RBAC[SYS-3: Seed RBAC<br/>Roles + permissions]
    SEED_RBAC --> SEED_CONFIG[SYS-9: Seed System Config<br/>Feature flags + defaults]
    SEED_CONFIG --> BOOTSTRAP[SYS-1: Bootstrap Superadmin<br/>Create admin user from env vars]
    BOOTSTRAP --> SEED_REGISTRY[SYS-4: Seed Model Registry<br/>Providers + models]
    SEED_REGISTRY --> SEED_BILLING[SYS-10: Seed Billing Tiers<br/>Free/Team/Platform/Enterprise]
    SEED_BILLING --> READY[Platform Ready]
    READY --> PROVISION[SYS-5: Superadmin provisions<br/>first customer org]

    style DEPLOY fill:#e1f5fe
    style READY fill:#c8e6c9
```

All seed steps are idempotent. Re-deploying runs the same sequence and skips already-completed steps.

---

## Scaling Strategy

### Phase 1 — MVP (Low Traffic)

```
1x Astro instance (SSR + API)
1x Worker instance
MongoDB Atlas M10 (3-node replica set)
Redis single instance (or skip — use in-memory cache)
S3 for file storage
```

Handles tens of orgs, hundreds of users. Single-digit concurrent evaluations.

### Phase 2 — Growth

```
2-4x Astro instances behind LB
2x Worker instances
MongoDB Atlas M30 (dedicated, auto-scaling storage)
Redis cluster
S3 with lifecycle policies
CDN for static assets
```

Handles hundreds of orgs, thousands of users. Tens of concurrent evaluations.

### Phase 3 — Enterprise Scale

```
Auto-scaling Astro instances (4-16)
Auto-scaling Worker instances (2-8)
MongoDB Atlas M50+ (sharded by organizationId if needed)
Redis cluster with read replicas
S3 with cross-region replication
CDN with edge functions
Dedicated clusters for large enterprise tenants (optional)
```

---

## Security & Compliance Infrastructure

| Concern | Implementation |
| --- | --- |
| **Encryption in transit** | TLS everywhere — CDN to LB, LB to app, app to database, app to external services |
| **Encryption at rest** | MongoDB Atlas encryption at rest (AES-256). S3 server-side encryption. |
| **Secret management** | Environment variables in production. No secrets in code, config files, or client bundles. |
| **Network isolation** | Database and Redis in private subnet. App tier in public subnet behind LB. Worker in private subnet. |
| **Audit logging** | SYS-12. Every state-changing operation logged with actor, action, resource, timestamp. Append-only. |
| **Backup** | MongoDB Atlas automated backups (point-in-time recovery). S3 versioning for file storage. |
| **Monitoring** | Application metrics (response time, error rate, throughput). Infrastructure metrics (CPU, memory, disk). Alerting via PagerDuty/Opsgenie. |

---

## Monitoring & Observability

```mermaid
graph LR
    subgraph "Application"
        APP[Astro App]
        WORKER[Worker]
    end

    subgraph "Observability Stack"
        METRICS[Metrics<br/>Prometheus / CloudWatch]
        LOGS[Logs<br/>Structured JSON]
        TRACES[Traces<br/>OpenTelemetry]
        ALERTS[Alerting<br/>PagerDuty / Opsgenie]
    end

    subgraph "Dashboards"
        GRAFANA[Grafana / CloudWatch Dashboards]
    end

    APP --> METRICS
    APP --> LOGS
    APP --> TRACES
    WORKER --> METRICS
    WORKER --> LOGS
    WORKER --> TRACES

    METRICS --> GRAFANA
    LOGS --> GRAFANA
    TRACES --> GRAFANA
    METRICS --> ALERTS
```

| Signal | What to Track |
| --- | --- |
| **Metrics** | Request latency (P50/P95/P99), error rate, evaluation duration, queue depth, active sessions, DB connection pool |
| **Logs** | Structured JSON. Request ID on every log line. Audit events. Error stack traces. |
| **Traces** | Request-to-response traces. Evaluation job traces (API → queue → worker → AI provider → DB). |
| **Alerts** | Error rate spike, evaluation queue backlog, database connection failures, external service degradation, certificate expiry |
