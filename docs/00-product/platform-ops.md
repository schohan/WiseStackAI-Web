# Platform Ops — product requirements

**Status:** Implemented  
**Tier:** 0 (platform foundation / Superadmin)  
**Use cases:** [UC-0.6](user-stories-by-module.md), extends [UC-0.3](user-stories-by-module.md)  
**UI:** `/app/admin/ops` (nav: **Ops**)  
**Module:** [`docs/03-modules/admin/`](../03-modules/admin/module-context.md)

Platform Ops is the Superadmin **production-support dashboard** for long-running jobs. It is not a tenant feature. Superadmins use it to see what is running, which tenant owns it, and why a job is stuck — during customer calls and incident debugging.

The page copy: visibility into eval runs, synthesis jobs, **Quick Compare** and the **job queue**. Every job runs in the TypeScript worker from the MongoDB `jobQueue` collection; each tab shows the product record and, in its detail panel, the queue job behind it.

---

## Access

- Superadmin only. Non-superadmins hitting `/app/admin/ops` are redirected to `/app`.
- APIs under `/api/admin/ops/*` require auth + `requireSuperadmin`.
- Browser calls must send `credentials: "include"`.

---

## Tabs (all features on this page)

Hash routing: `#overview` (default), `#evals`, `#synthesis`, `#quick-compare`, `#queue`. `#registry-refresh` maps to **Overview**.

### 1. Overview

Counts from MongoDB plus worker queue health:

| Block | What it shows |
| --- | --- |
| Workers | Queued and running jobs by type, age of the oldest queued job, running jobs with expired leases, jobs failed in the last 24 hours. Warns when a job has waited over 5 minutes (no worker taking jobs) or a lease has expired (a worker died; another takes the job over). |
| Eval runs | Total, active, counts by status; recent runs |
| Synthesis jobs | Total, active (`queued` / `parsing` / `generating`), counts by status |
| Quick Compare jobs | Total, active (`queued` / `running`), counts by status |
| Registry refresh jobs | Total, active, counts by status; recent jobs |

### 2. Eval runs

Paginated **persisted** benchmark runs across tenants (MongoDB `benchmarks`). Filters: organization, status. Row: run id, tenant, status, progress, models, times. **View** opens the eval detail panel: the benchmark record, its config / trace / results JSON, and its queue job. Superadmin can **cancel** an in-flight run; the cancel sets the queue job's cancel flag and the worker stops within a few seconds.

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

**View** opens [Synthesis detail](#synthesis-detail). Optional **cancel** cancels the synthesis queue job.

### 4. Quick Compare

Paginated **persisted** Quick Compare jobs (`quickCompares`). Engineers start them from a project's Shortlist stage. Filters: organization, status (`queued` \| `running` \| `completed` \| `failed` \| `cancelled`). Row: job id, tenant, status, category, progress, model count, credits, created. **View** opens the comparison and its queue job. Superadmin can **cancel** an in-flight comparison.

### 5. Job queue

Jobs in `jobQueue`, newest first, filterable by type (`benchmark_run`, `golden_synthesis`, `quick_compare`, `quick_prompt`, `registry_refresh`) and status. Each row shows the type, status, attempts, the worker holding the lease, and timestamps; **View** shows the payload (ids only, never provider keys) and the last error. Finished jobs are kept for 7 days. Use the other tabs for customer-facing status.

### Registry refresh (on Overview)

Recent registry refresh runs are summarized here. Creating and scheduling them is a superadmin **Jobs** task at `/app/admin/jobs`: every job has an hourly, daily, or weekly UTC schedule and can also be run now. Runs still land in `registryRefreshJobs` and pull OpenRouter / Artificial Analysis (and other saved provider sources) into `providers` + `stagedModels`. Detail and cancel stay on `/api/admin/ops/registry-refresh-jobs`. Registry refresh is **not** a tenant synthesis or eval job; it keeps the global model catalog current (UC-0.2).

---

## Synthesis detail

**Synthesis job** (MongoDB `goldenSynthesisJobs`): job id, status, tenant, mode, provider, progress, draft sample count, credits estimated/charged, dataset name, error, created/completed, plus JSON drill-down for options, contexts, document IDs, and a preview of the first five draft samples.

**Queue job** (`jobQueue`): job id, type, status, attempts, worker and lease expiry while running, cancel requested, last error, queued/started/finished times, payload.

---

## APIs

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/ops/overview` | Counts, worker queue health, recent evals / registry jobs |
| GET | `/api/admin/ops/eval-runs` | Paginated eval runs |
| GET | `/api/admin/ops/eval-runs/:runId` | Eval detail with its queue job |
| POST | `/api/admin/ops/eval-runs/:runId?action=cancel` | Cancel the run's queue job |
| GET | `/api/admin/ops/synthesis-jobs` | Paginated synthesis jobs (`organizationId`, `status`, `limit`, `offset`) |
| GET | `/api/admin/ops/synthesis-jobs/:jobId` | Synthesis detail with its queue job |
| POST | `/api/admin/ops/synthesis-jobs/:jobId?action=cancel` | Cancel the synthesis queue job |
| GET | `/api/admin/ops/quick-compare-jobs` | Paginated Quick Compare jobs |
| GET/POST | `/api/admin/ops/quick-compare-jobs/:jobId` | Detail / cancel |
| GET | `/api/admin/ops/queue-jobs` | Queue jobs (`type`, `status`, `limit`) |
| GET/POST | `/api/admin/ops/registry-refresh-jobs` | List / trigger registry refresh |
| GET/POST | `/api/admin/ops/registry-refresh-jobs/:jobId` | Detail / cancel |

---

## Out of scope

- Creating synthesis jobs or evals as Superadmin (no impersonated tenant write from this page except cancel).
- User-level impersonation (still deferred; assume-org is separate).
- Replacing `/api/admin/health` — health counts remain; Platform Ops is job-centric.
