# Platform Ops — product intent

**Stories:** UC-0.6, extends UC-0.3 ([user-stories-by-module.md](user-stories-by-module.md)) · **Page:** `/app/admin/ops` (sidebar: **Ops**) · **Access, routes and code:** [`docs/03-modules/admin.md`](../03-modules/admin.md)

Platform Ops is the superadmin's production-support page for background jobs. It is not a tenant feature. A superadmin uses it during customer calls and incidents to see what is running, which tenant owns it, and why a job is stuck.

Every background job runs in the worker from the MongoDB job queue. Each tab shows the product record (a benchmark run, a synthesis job, a Quick Compare) and, in its detail panel, the queue job behind it.

---

## Tabs

| Tab | What the superadmin sees and does |
| --- | --- |
| **Overview** | Counts by status for eval runs, synthesis jobs, Quick Compares and registry refresh runs, plus a **Workers** block: queued and running jobs by type, age of the oldest queued job, running jobs whose lease expired, and failures in the last 24 hours. It warns when a job has waited over 5 minutes (no worker is taking jobs) or a lease has expired (a worker died; another will take the job over). |
| **Eval runs** | Benchmark runs across tenants, filtered by tenant and status. **View** shows the run's config, results and trace, and its queue job. An in-flight run can be cancelled; the worker stops within seconds. |
| **Synthesis** | Golden synthesis jobs across tenants: tenant, status, mode, draft count, credits. **View** shows options, contexts, a preview of the first drafts and the queue job. An in-flight job can be cancelled. Jobs are started by engineers in a project, never here ([golden-synthesis.md](golden-synthesis.md)). |
| **Quick Compare** | Quick Compare jobs across tenants with status, progress, model count and credits. **View** shows the comparison and its queue job; an in-flight one can be cancelled. |
| **Job queue** | The raw queue, newest first, filtered by type (`auto_top_off`, `benchmark_run`, `golden_synthesis`, `quick_compare`, `quick_prompt`, `registry_refresh`) and status: attempts, the worker holding the lease, the payload (ids only, never provider keys) and the last error. Finished jobs are kept 7 days. For customer-facing status use the other tabs. |

Registry refresh runs are summarized on Overview. They are created and scheduled on the superadmin **Jobs** page (`/app/admin/jobs`), and keep the global model catalog current (UC-0.2).

---

## Typical uses

- **"My benchmark is stuck."** Find the run in Eval runs, open it, check its queue job: still queued means no worker is taking jobs (Overview warns); an expired lease means the worker died and the job will be retried.
- **"The drafts never arrived."** Find the job in Synthesis; the queue job's last error says why.
- **A runaway job.** Cancel it from its tab; the worker sees the cancel flag and stops.

Runbooks: [08-benchmark-runs.md](../runbooks/08-benchmark-runs.md), [07-datasets-and-drafting.md](../runbooks/07-datasets-and-drafting.md).

---

## Not built

- Starting jobs, or writing tenant data, from this page (cancel is the only action).
- User impersonation. (A superadmin can assume an organization, which is separate.)
- A health dashboard page; health counts come from the admin health API.
