# Runbooks

How to run WiseStackAI and how each of its workflows works, one page each. There are two kinds:

- **Run the platform** (14–19 and 21–28, plus 00): tasks for superadmins and the engineers who operate an environment, step by step.
- **Workflows** (01–13, 20): one product workflow each, for engineers who debug it: what and when, code path, data, settings, test it, debug it, failure modes and undo. Some also hold the superadmin steps for that workflow, such as deleting a tenant (12) or invoicing a customer (09).

Deeper design docs live elsewhere in `docs/`; runbooks link to them rather than repeat them.

## Run the platform

| # | Task | Use it to |
| --- | --- | --- |
| [14](14-set-up-an-environment.md) | Set up an environment | Stand up a laptop, a shared dev server, a production-like test or staging server, or production on a VPS or Cloud Run / Fargate |
| [21](21-set-up-a-server.md) | Set up a server from start to finish | Take a home or rented server to a running, backed-up and monitored environment with one script and one settings file (`deploy/server/setup.sh`) |
| [22](22-monitoring-and-alerts.md) | Monitoring and alerts | Send logs and figures to Grafana, load the alerts, and know what to do when one fires |
| [00](00-new-database.md) | Create an environment's database | Set up MongoDB for any environment, with or without Docker (`deploy/ops db init <env>`) |
| [15](15-read-settings.md) | Read a running environment's settings | See which settings a running web or worker actually has, without exposing secrets |
| [16](16-trace-a-request.md) | Trace a user request | Follow one user's failing request through web, the job queue and the worker |
| [17](17-logs.md) | Configure logs | Send logs to stdout, rotating files, Splunk or a log shipper; set the level |
| [18](18-mock-or-live.md) | Switch between mock and live | Turn real model calls, payments, email and storage on or off per environment |
| [19](19-backups-and-restore.md) | Back up and restore | Schedule backups, copy them off the host, restore, and rehearse it |
| [23](23-rehearse-a-restore.md) | Rehearse a restore | Prove that a backup can be restored, on a throwaway copy that never touches live data (`deploy/ops rehearse`) |
| [24](24-release-stop-start.md) | Release, roll back, stop and start | Change what is running, and go back when it goes wrong |
| [25](25-secrets.md) | Keep and rotate secrets | Save the one passphrase a rebuild needs, and replace any key (`deploy/ops secrets`) |
| [26](26-routine-checks.md) | Routine checks | One command for app, jobs, disk and backups (`deploy/ops health`), and what to do weekly, monthly and quarterly |
| [27](27-rebuild-a-lost-server.md) | Rebuild a lost server | Bring an environment back on a new machine from the off-site backup |
| [28](28-check-payments.md) | Check payments in the Stripe sandbox | Prove auto top-off, refunds and disputes with one command (`pnpm stripe:check`) before a release or going live |
| [12](12-org-suspension-and-deletion.md) | Suspend a tenant or delete its data | Cut an organization off at once, or remove its data for good (`deploy/ops tenant`) |
| [09](09-billing-and-credits.md#invoice-a-customer) | Invoice a customer | Bill a customer through Stripe, including enterprise contracts; set their plan and credits |

### Before you start

- **Environments.** There are four: `dev`, `test`, `staging` and `production`. Every command takes one, as in `deploy/ops status staging`. On a laptop all four can run side by side; on a server, one environment per host.
- **Where commands run.** `deploy/ops` runs on the machine that hosts the environment: your laptop for a laptop stack, or the server as its deploy user (for example `~/wisestack/staging/current/deploy/ops`). Managed platforms (Cloud Run, Fargate) use the platform's own tools; each page says what to use there.
- **Your superadmin login** comes from the environment's `bootstrap.env` when its database is first set up. Change the password after the first sign-in. Platform Ops is at `/app/admin/ops`.
- **Secrets.** Several commands can print secrets. Run them only on a terminal you control, and never paste their output into a ticket or chat.

## Workflows

| # | Workflow | Who starts it | Entry point |
| --- | --- | --- | --- |
| [01](01-local-setup-and-first-boot.md) | Local setup and first boot | Engineer | `pnpm initdb`, `pnpm dev:full` |
| [02](02-platform-setup.md) | Providers, default models, feature flags | Superadmin | `/app/admin/providers`, `/app/admin/platform-models` |
| [03](03-org-onboarding.md) | Org onboarding | New user or superadmin | `/app/onboarding`, `/app/admin/tenants` |
| [04](04-user-invite-and-onboarding.md) | Invite a user | Org admin | `/app/members` → `/invites/<token>` |
| [05](05-roles-and-access.md) | Roles and access ("Forbidden") | Org admin | `/app/members` |
| [06](06-projects-and-quick-compare.md) | Projects and Quick Compare | Member | `/app/projects/<id>/compare/new` |
| [07](07-datasets-and-drafting.md) | Datasets and drafting | Member | Project → Datasets, or Start with a dataset |
| [08](08-benchmark-runs.md) | Benchmark runs and stuck jobs | Member | `/app/projects/<id>/compare/dataset` |
| [09](09-billing-and-credits.md) | Billing and credits | Org admin, Stripe | `/app/settings/billing` |
| [10](10-reporting-and-maintenance.md) | Reports, spend, scheduled maintenance | Org admin, scheduler | `/app/settings/reports`, `main.mjs maintenance` |
| [11](11-user-offboarding.md) | Deactivate, remove or delete a user | Org admin or user | `/app/members` |
| [12](12-org-suspension-and-deletion.md) | Suspend an org; delete its data | Superadmin | `/app/admin/tenants` |
| [13](13-drift-watch.md) | Drift watch | Member, scheduler | Benchmark → Drift watch |
| [20](20-api-keys-and-rate-limit.md) | API keys and the API rate limit | Org admin, API clients | `/app/settings/integrations`, `Authorization: Bearer wsk_…` |

## Commands in these pages

The `curl` checks and `db.` queries in these pages are written for a local stack. On a deployed stack, run every operation through `deploy/ops` (see `deploy/README.md`), and run the `db.` queries in `deploy/ops shell <env> mongo`.

## Known gaps

Recorded where they bite, collected here:

- Org deletion is a manual procedure: `deploy/ops tenant` removes the database records; uploads and Stripe are by hand ([12](12-org-suspension-and-deletion.md)).
- The app makes no invoices; Dashboard invoices don't add credits ([09](09-billing-and-credits.md#invoice-a-customer)).
- A request leaves no log line with its ID unless the code handling it logs something; traces aren't exported ([16](16-trace-a-request.md)).
- No UI or API sets per-org limit overrides ([09](09-billing-and-credits.md)).
- Only the user can restore a deleted account (no admin action), and a sole org admin can delete their account ([11](11-user-offboarding.md)).
- Cancelling a benchmark doesn't always refund ([08](08-benchmark-runs.md)).

## Keeping them true

- A change to a workflow updates its runbook in the same commit (see `AGENTS.md`).
- `pnpm test:run` includes `src/test/docs/doc-paths.test.ts`, which fails if any path a living doc cites in backticks no longer exists. It checks paths from the repository root (`src/`, `public/`, `docs/`, `deploy/`, `scripts/`, `test/`) and app source paths (`lib/`, `pages/`, `components/`, `runtime/`, `layouts/`, `marketing/`, read from `src/`). Git-ignored paths, such as local `.env` files, are skipped because they never exist in CI or a fresh checkout.
- New runbook: copy [_template.md](_template.md) for a workflow or [_task-template.md](_task-template.md) for an operator task, and add a row to the matching table.

## Other docs

- Architecture and the stuck-job triage chart: `docs/02-architecture/04-infrastructure.md`
- Laptop setup: `SETUP.md`. Deployment, and which script to use when: [deploy/README.md](../../deploy/README.md#start-here)
- Per-feature operations notes: `docs/features/*/ops.md`
