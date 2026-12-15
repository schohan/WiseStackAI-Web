# Playbook 03: Trace a user request

A user reports that something failed. This playbook finds out what happened to their request: in web, in the job queue if it started a job, and in the worker that ran it.

## What there is to follow

- **Request ID.** Every response carries an `x-request-id` header. A gateway or load balancer in front may send its own; the app keeps it if it's a plain token (letters, digits, `. _ : -`, up to 200 characters), and otherwise makes a UUID. Log lines written while the request is handled carry it as `requestId`.
- **Job ID.** A request that starts work (Quick Compare, Quick Prompt, drafting, a benchmark, a registry refresh) queues a job in `jobQueue`. Worker log lines carry its `jobId`, not the request ID.
- **Organization and user.** Workflow log lines carry `orgId`; the audit log (`auditLogs`) records who changed what, with `organizationId`, `actor` and `timestamp`.

**Limits today:**

- Web writes no access log: a request that logs nothing while it's handled leaves no line with its ID.
- A few API routes report errors with plain `console.error` text, without the request ID.
- OpenTelemetry trace IDs (`traceId`, `spanId`) appear on log lines only when a span is active, and spans aren't exported anywhere.

The steps below work around these limits; see [what's missing](#whats-missing).

## 1. Collect what the user saw

- **The request ID.** In the browser: Developer Tools → Network → the failed request → Response Headers → `x-request-id`. From an API client: `curl -i` shows it.
- **When** (with time zone), **who** (email), **which organization**, the **page or API path**, and the **error text** on screen (API errors return a JSON `code`, such as `ORG_SUSPENDED` or `INSUFFICIENT_CREDITS`).

## 2. Find the log lines

Docker (laptop or server):

```bash
deploy/ops logs staging --since 2h | grep '<request-id>'              # every service
deploy/ops logs staging web --since 2h | grep -iE 'error|<org-id>'    # around it, when the ID isn't logged
```

`deploy/ops logs` interleaves every replica of a role, so you don't need to know which web container served the request. Log lines are JSON; add `| jq .` (or `| grep -o '{.*}' | jq .`) to read them.

- **Splunk** ([playbook 04](04-logs.md)): search `requestId="<request-id>"`, then widen to `orgId="<org-id>"` around the same time.
- **Log files** (`LOG_SINK=file`): Platform Ops → Logs (`/app/admin/logs?requestId=<request-id>`) filters by request ID and also shows the worker lines of jobs that request started, as long as they're in the same file.
- **Cloud Run / Fargate:** Cloud Logging query `jsonPayload.requestId="<request-id>"`; CloudWatch Logs Insights `filter requestId = "<request-id>"`.

## 3. If the request started a job

Find the job. On the job's page in Platform Ops → Jobs (`/app/admin/jobs`) you see its type, status, attempts and last error. From the database (`deploy/ops shell staging mongo`):

```js
// Jobs for that organization around the time
db.jobQueue.find(
  { "payload.organizationId": "<org-id>", createdAt: { $gte: ISODate("2026-12-15T09:00:00Z") } },
  { type: 1, status: 1, attempts: 1, lastError: 1, createdAt: 1, finishedAt: 1 }
).sort({ createdAt: -1 })
```

Then follow the job in the worker logs:

```bash
deploy/ops logs staging worker --since 2h | grep '<job-id>'
```

`status` is `queued`, `running`, `completed`, `failed` or `cancelled`. A job stuck in `running` whose `leaseExpiresAt` has passed is picked up by another worker; for a job that stays stuck, follow the [stuck-job triage](../02-architecture/04-infrastructure.md#triage-a-stuck-job) and the [benchmark runbook](../runbooks/08-benchmark-runs.md).

## 4. See what changed

```js
db.auditLogs.find({ organizationId: "<org-id>", timestamp: { $gte: ISODate("2026-12-15T09:00:00Z") } })
  .sort({ timestamp: -1 }).limit(50)
```

This shows role changes, suspensions, billing changes and other administrative actions, with the actor. A 403 often traces back to a role change here ([roles and access](../runbooks/05-roles-and-access.md)).

## 5. Reproduce it as the user

In Platform Ops → Tenants, **Assume** (on the organization's row or its tenant page) lets a superadmin see the app as that organization. Repeat the user's steps with the browser's Network tab open, and note the new request ID.

## Common answers

| What you find | Meaning |
| --- | --- |
| 503 `DB_UNAVAILABLE` | Web can't reach MongoDB: `deploy/ops status`, then the database ([database runbook](../runbooks/00-new-database.md#failure-modes)) |
| 403 `ORG_SUSPENDED` | The organization is suspended ([playbook 07](07-suspend-or-delete-a-tenant.md)) |
| 403 with a permission name | The user's role lacks it ([runbook 05](../runbooks/05-roles-and-access.md)) |
| 402, or `INSUFFICIENT_CREDITS` | Out of credits ([billing runbook](../runbooks/09-billing-and-credits.md)) |
| Job `failed`, `lastError` names a provider | The provider refused or timed out: check the provider connection in Platform Ops → Providers |
| Job never leaves `queued` | No worker is running, or none takes that job type: `deploy/ops status`, `deploy/ops logs <env> worker` |

## What's missing

To make every request traceable from its ID alone, the app needs:

- one access log line per request: method, path, status, duration, user, organization and request ID;
- the request ID stored on each job it queues, so worker lines can name it;
- `console.error` calls switched to the logger;
- an OpenTelemetry exporter (OTLP) for traces.

These are recorded in `docs/plans/todo.md`.
