# Superadmin playbooks

Step-by-step instructions for the people who install and run WiseStackAI: superadmins and the engineers who operate it for them. Each playbook is a task, start to finish. For how a workflow works inside, see the [runbooks](../runbooks/README.md); for the deployment tooling itself, see [deploy/README.md](../../deploy/README.md).

| # | Playbook | Use it to |
| --- | --- | --- |
| [01](01-set-up-an-environment.md) | Set up an environment | Stand up a laptop, a shared dev server, a production-like test or staging server, or production on a VPS or Cloud Run / Fargate |
| [02](02-read-settings.md) | Read a running environment's settings | See which settings a running web or worker actually has, without exposing secrets |
| [03](03-trace-a-request.md) | Trace a user request | Follow one user's failing request through web, the job queue and the worker |
| [04](04-logs.md) | Configure logs | Send logs to stdout, to rotating files, or to Splunk; set the level |
| [05](05-mock-or-live.md) | Switch between mock and live | Turn real model calls, payments and email on or off per environment |
| [06](06-backups-and-restore.md) | Back up and restore | Schedule backups, copy them off the host, restore, and rehearse it |
| [07](07-suspend-or-delete-a-tenant.md) | Suspend a tenant or delete its data | Cut an organization off at once, and remove its data for good |
| [08](08-invoices.md) | Invoice a customer | Bill a customer through Stripe, including enterprise contracts |

## Before you start

- **Environments.** There are four: `dev`, `test`, `staging` and `production`. Every command below takes one, as in `deploy/ops status staging`. On a laptop each runs side by side; on a server, one environment per host.
- **Where commands run.** `deploy/ops` runs on the machine that hosts the environment: your laptop for a laptop stack, or the server as its deploy user (for example `~/wisestack/staging/current/deploy/ops`). Managed platforms (Cloud Run, Fargate) use the platform's own tools; each playbook says what to use there.
- **Your superadmin login** comes from the environment's `bootstrap.env` when its database is first set up. Change the password after the first sign-in. Platform Ops is at `/app/admin/ops`.
- **Secrets.** Several commands here can print secrets. Run them only on a terminal you control, and never paste their output into a ticket or chat.
