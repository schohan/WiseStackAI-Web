# Platform Ops — product requirements

**Status:** Implemented  
**Tier:** 0 (platform foundation / Superadmin)  
**Use cases:** [UC-0.6](user-stories-by-module.md), extends [UC-0.3](user-stories-by-module.md)  
**UI:** `/app/admin/ops` (nav: **Ops**)  
**Module:** [`docs/03-modules/admin/`](../03-modules/admin/module-context.md)

Platform Ops is the Superadmin **production-support dashboard** for long-running jobs. It is not a tenant feature. Superadmins use it to see what is running, which tenant owns it, and why a job is stuck — during customer calls and incident debugging.

The page copy: visibility into eval runs, synthesis jobs, **Quick Compare jobs**, and the execution plane backend.

---

## Access

- Superadmin only. Non-superadmins hitting `/app/admin/ops` are redirected to `/app`.
- APIs under `/api/admin/ops/*` require auth + `requireSuperadmin`.
- Browser calls must send `credentials: "include"`.

---

## Tabs (all features on this page)

Hash routing: `#overview` (default), `#evals`, `#synthesis`, `#trials`, `#execution-plane`. `#registry-refresh` currently maps to **Overview**.

### 1. Overview

Control-plane counts plus execution-plane reachability:

| Block | What it shows |
| --- | --- |
| Execution plane health | URL, `healthz` / `readyz`, reachable flag |
| Eval runs | Total, active, counts by status; recent runs |
| Synthesis jobs | Total, active (`queued` / `parsing` / `generating`), counts by status |
| Quick Compare jobs | Total, active (`queued` / `running`), counts by status |
| Registry refresh jobs | Total, active, counts by status; recent jobs |
| Execution Plane jobs | Backend counts and recent jobs from the configured service |

### 2. Eval runs

Paginated **persisted** benchmark runs across tenants (MongoDB `benchmarks`). Filters: organization, status. Row: run id, tenant, status, progress, models, times. **View** opens the eval detail panel (control-plane fields + execution-plane config / trace / results JSON). Superadmin can **cancel** an in-flight run on the backend.

### 3. Synthesis

Paginated **persisted** golden synthesis jobs (`goldenSynthesisJobs`). This is the Superadmin view of [golden synthesis](golden-synthesis.md). Jobs are **not created here**; engineers start them from a project's Datasets tab (`/app/projects/:id/datasets`).

| Column | Meaning |
| --- | --- |
| Job | Control-plane `_id` |
| Tenant | Owning org (link to tenant admin) |
| Status | `queued` \| `parsing` \| `generating` \| `ready_for_review` \| `failed` \| `cancelled` \| `committed` |
| Mode | `from_contexts` or `from_documents` |
| Samples | Count of draft goldens |
| Credits | Credits charged after generation |
| Created | Job create time |

**View** opens [Synthesis detail](#synthesis-detail). Optional **cancel** posts to the execution plane.

### 4. Trials

Paginated **persisted** Quick Compare jobs (`quickCompares`). Engineers start them from a workspace Quick Compare tab. Filters: organization, status (`queued` \| `running` \| `completed` \| `failed` \| `cancelled`). Row: job id, tenant, status, category, progress, model count, credits, created. **View** opens control-plane + execution-plane detail. Superadmin can **cancel** an in-flight trial.

### 5. Execution plane

Jobs reported by the configured Execution Plane:

- Eval jobs (job id, status, org, progress, scenario).
- Synthesis jobs (job id, status, mode, started at).
- Quick Compare jobs (job id, status, scenario).

Python reads durable job state from its job database. The local TypeScript mock keeps jobs in memory. Use **Eval runs**, **Synthesis**, and **Trials** for MongoDB records and customer-facing status.

Clicking a live synthesis row loads `/api/admin/ops/execution-plane/synthesis/:jobId` (execution-plane admin detail, not the control-plane record).

### Registry refresh (on Overview)

Recent registry refresh runs are summarized here. Creating and scheduling them is a superadmin **Jobs** task at `/app/admin/jobs`: every job has an hourly, daily, or weekly UTC schedule and can also be run now. Runs still land in `registryRefreshJobs` and pull OpenRouter / Artificial Analysis (and other saved provider sources) into `providers` + `stagedModels`. Detail and cancel stay on `/api/admin/ops/registry-refresh-jobs`. Registry refresh is **not** a tenant synthesis or eval job; it keeps the global model catalog current (UC-0.2).

---

## Synthesis detail

Split into two tables:

**Control plane** (MongoDB): job id, status, tenant, mode, provider, progress, draft sample count, credits estimated/charged, execution job id, dataset name, error, created/completed, plus JSON drill-down for options, contexts, document IDs, and a preview of the first five draft samples.

**Execution Plane** (backend job record, subject to retention): backend status, job detail, results, error.

---

## Why two lists of synthesis jobs

| List | Source | Survives restart | Tenant-aware billing / dataset |
| --- | --- | --- | --- |
| `#synthesis` | `goldenSynthesisJobs` | Yes | Yes |
| `#execution-plane` synthesis table | Execution Plane job store | Yes with Python and persistent storage | Backend job data |

The same split exists for evals (`#evals` vs live eval jobs).

---

## APIs

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/ops/overview` | Counts, health, recent evals / registry jobs |
| GET | `/api/admin/ops/eval-runs` | Paginated eval runs |
| GET | `/api/admin/ops/eval-runs/:runId` | Eval detail (both planes) |
| POST | `/api/admin/ops/eval-runs/:runId?action=cancel` | Cancel eval on backend |
| GET | `/api/admin/ops/synthesis-jobs` | Paginated synthesis jobs (`organizationId`, `status`, `limit`, `offset`) |
| GET | `/api/admin/ops/synthesis-jobs/:jobId` | Synthesis detail (both planes) |
| POST | `/api/admin/ops/synthesis-jobs/:jobId?action=cancel` | Cancel synthesis on backend |
| GET | `/api/admin/ops/execution-plane/jobs` | Live eval + synthesis queues |
| GET | `/api/admin/ops/execution-plane/evals/:jobId` | Live eval job |
| GET | `/api/admin/ops/execution-plane/synthesis/:jobId` | Live synthesis job |
| GET/POST | `/api/admin/ops/registry-refresh-jobs` | List / trigger registry refresh |
| GET/POST | `/api/admin/ops/registry-refresh-jobs/:jobId` | Detail / cancel |

---

## Out of scope

- Creating synthesis jobs or evals as Superadmin (no impersonated tenant write from this page except cancel).
- User-level impersonation (still deferred; assume-org is separate).
- Replacing `/api/admin/health` — health counts remain; Platform Ops is job-centric.
