# Runbook: Trace a user request

A user reports that something failed. This runbook finds out what happened to their request: in web, in the job queue if it started a job, and in the worker that ran it.

## The short way

```bash
deploy/ops trace <env> <request-id>             # the whole story: API call, job, provider calls, errors
deploy/ops trace <env> <job-id>                 # the same, starting from a job
deploy/ops trace <env> <org-id> --since 2h      # which requests an organization (or user) made
deploy/ops trace <env> --errors --since 1h      # everything that went wrong
```

It prints a timeline with the time since the request began, the process that wrote each line, and the full error where there is one. It reads the rotating log files, needs no database, and works while the app is down. `--json` prints the raw lines for `jq`; `--limit` sets how many requests a list shows (50).

The files are kept while Grafana isn't connected (`MONITORING=0`, the default). With `MONITORING=1`, search Loki instead: `{env="<env>"} |= "<request-id>"`. To have both, set `LOG_FILE_FALLBACK=on` ([runbook 17](17-logs.md)).

Under `pnpm dev`: `pnpm trace <request-id>`.

## From the browser

**Platform Ops → Logs** (`/app/admin/logs`, superadmins only) reads the same files:

1. Choose the time, then the **organization** (name or ID), the **user** (email or ID), or paste the **request or job ID** from the error page. An ID is looked up in everything kept, whatever the time says. **View logs** on a tenant's page opens it with that organization chosen.
2. Narrow by **request type** (sign-ups, invites, payments, comparisons…), by **Warnings and errors**, or by text in any line. **Hide views and reads** leaves only requests that could change something.
3. Choose a bar in the chart to see only that time. **All lines** shows single log lines, including the processes' own.
4. Open a request for its timeline: every line, the jobs it started, and the full error. **Started** is when the request arrived, and the times in the timeline count from it. Lines are in the order things began: a request or an outgoing call is written when it ends, but is listed where it started, with its length in `durationMs`. A list goes by that time too: a job that fails now, for a request made before the chosen time, is under **All lines**. **Copy link** gives a colleague the same request.

An organization's results include its members' requests that name no organization, such as sign-ins. A failed sign-in names nobody, because email addresses aren't logged: look for type "Sign-in and passwords" around the time.

## What there is to follow

- **Request ID.** Every response carries an `x-request-id` header. A gateway or load balancer in front may send its own; the app keeps it if it's a plain token (letters, digits, `. _ : -`, up to 200 characters), and otherwise makes a UUID. Every log line written while the request is handled carries it as `requestId`, **and so does every line of the jobs it queued**, in the worker, on every attempt.
- **Job ID.** `jobId` is always the queue job (`jobQueue`), so it is the same on every line of a request that queued one job, retries included. A rerun queues a new job, with a new ID. Lines written before 2026-12-22 may show a comparison's, dataset generation's or drift check's own ID there.
- **The record's own ID** has its own field:
  - Benchmarks: `benchmarkId`, with the run in `runId`, the two IDs in a results page's address (`/benchmark/<benchmarkId>/runs/<runId>`).
  - Quick Compare: `comparisonId`, the ID in the comparison's address, with the run in `runId`.
  - Dataset generation: `synthesisJobId`. Drift check of a model choice: `checkId`, new for each check.
- **Maintenance passes** have a request ID too (`maintenance-<uuid>`), and the jobs they queue keep it.
- **Organization and user.** `orgId` and `userId` are on the lines once sign-in is known (for a Stripe event, once its customer is); the audit log (`auditLogs`) records who changed what.

What is logged for each request:

| Line (`msg`) | Says |
| --- | --- |
| `request` | One per request: method, path, route, status, duration, database calls and their time (`dbMs` adds the calls up, so calls made at once can come to more than the duration). A refusal also has the `code` and `error` the user saw |
| `request failed` | The error behind a 500 (or a 503 when the database was lost partway), with its stack |
| `[mongodb] Connection lost`, `[mongodb] Connection attempt failed`, `[mongodb] Connected successfully` | The web app's database connection |
| `job queued`, `job started`, `job completed`, `job failed`, `job will retry`, `job cancelled`, `closed abandoned job` | Each step of a job: type, what it is about (`comparisonId`, `runId`, `modelCount`…; `logFields` on the queued job), attempt, how long it waited and ran, which worker, and the error |
| `outgoing call` | Each call to another service made with `fetch` (model providers, email): host, path, status, duration |
| `slow database command`, `database command failed` | Over 500 ms, or refused: command, collection, duration |
| `email sent`, `email refused…`, `webhook delivered`, `webhook delivery will retry`, `Stripe webhook received` | What left and arrived |
| `maintenance done`, `maintenance failed`, `process starting`, `process stopping`, `process crashed` | The processes themselves |

Never logged: request and response bodies, prompts, headers, query strings, email addresses, and secrets in a path such as invite and password-reset links (`[redacted]`). Health probes aren't logged.

**Error pages:** a page is rendered in full before it is sent, so one that breaks halfway gets the error page and a status of 500. Visitors see a plain message and the request ID. The error itself is in the closed **Error details** panel, only under `pnpm dev` or when `ENVIRONMENT` is `dev` or `test` (`src/lib/error-details.ts`).

**Limits:** file uploads to S3 and webhook deliveries don't leave an `outgoing call` line; their failures are logged by the code that made them.

## 1. Collect what the user saw

- **The request ID.** The "Something went wrong" and "Page not found" pages show it. Anywhere else in the browser: Developer Tools → Network → the failed request → Response Headers → `x-request-id`. From an API client: `curl -i` shows it.
- **When** (with time zone), **who** (email), **which organization**, the **page or API path**, and the **error text** on screen (API errors return a JSON `code`, such as `ORG_SUSPENDED` or `INSUFFICIENT_CREDITS`).

No request ID? Search by organization or user in [Platform Ops → Logs](#from-the-browser), or `trace <env> <org-id> --since 2h` lists that organization's requests with their status; pick the one that matches.

## 2. Find the log lines

Run `deploy/ops trace <env> <request-id>` as above. Other places to look:

- **Platform Ops → Logs** (`/app/admin/logs?requestId=<request-id>`), [as above](#from-the-browser).
- **`deploy/ops logs <env> --since 2h | grep '<request-id>'`** reads Docker's own copy, including the gateway's lines around it.
- **Splunk:** search `requestId="<request-id>"`.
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

Each job stores the `requestId` that queued it. Follow it with `deploy/ops trace staging <job-id>`.

`status` is `queued`, `running`, `completed`, `failed` or `cancelled`. A job stuck in `running` whose `leaseExpiresAt` has passed is picked up by another worker; for a job that stays stuck, follow the [stuck-job triage](../02-architecture/04-infrastructure.md#triage-a-stuck-job) and the [benchmark runbook](08-benchmark-runs.md).

## 4. See what changed

```js
db.auditLogs.find({ organizationId: "<org-id>", timestamp: { $gte: ISODate("2026-12-15T09:00:00Z") } })
  .sort({ timestamp: -1 }).limit(50)
```

This shows role changes, suspensions, billing changes and other administrative actions, with the actor. A 403 often traces back to a role change here ([roles and access](05-roles-and-access.md)).

## 5. Reproduce it as the user

In Platform Ops → Tenants, **Assume** (on the organization's row or its tenant page) lets a superadmin see the app as that organization. Repeat the user's steps with the browser's Network tab open, and note the new request ID.

## Common answers

| What you find | Meaning |
| --- | --- |
| 503 `DB_UNAVAILABLE`, or the page "We'll be right back" | Web can't reach MongoDB (public pages still load, as if signed out). It recovers by itself once the database answers: `deploy/ops status`, then the database ([database runbook](00-new-database.md#failure-modes)) |
| 403 `ORG_SUSPENDED` | The organization is suspended ([runbook 12](12-org-suspension-and-deletion.md)) |
| 403 with a permission name | The user's role lacks it ([runbook 05](05-roles-and-access.md)) |
| 402, `INSUFFICIENT_CREDITS` or `CREDIT_LIMIT_REACHED` | Out of credits, or a monthly limit ([billing runbook](09-billing-and-credits.md)) |
| Job `failed`, `lastError` names a provider | The provider refused or timed out: check the provider connection in Platform Ops → Providers |
| Job never leaves `queued` | No worker is running, or none takes that job type: `deploy/ops status`, `deploy/ops logs <env> worker` |

## What's missing

- Error messages inside a page (a failed save, for example) don't show the request ID; the user has to find it in the browser's developer tools.
- An OpenTelemetry exporter (OTLP). `OTEL_ENABLED` adds `traceId` and `spanId` to lines, and spans as `debug` lines.
