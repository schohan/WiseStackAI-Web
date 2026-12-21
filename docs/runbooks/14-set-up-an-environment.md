# Runbook: Set up an environment

Every environment runs the same image as three kinds of process (web, worker, scheduler) against one MongoDB database and one S3-compatible bucket. What changes between a laptop and production is where they run and a handful of settings.

**Setting up a server for the first time?** Follow [set up a server from start to finish](21-set-up-a-server.md); this page compares the options.

## Pick the shape

| You want | Where | Database | Uploads | HTTPS | Section |
| --- | --- | --- | --- | --- | --- |
| A developer's own copy of any environment | Laptop, Docker | In the stack, or `mongod` on the laptop | In the stack | No (localhost) | [A](#a-laptop) |
| A shared dev server for the team | Linux server on your LAN or a small VPS | In the stack, or `mongod` on the server | In the stack | Caddy's own CA on a LAN, Let's Encrypt on a VPS | [B](#b-shared-dev-server) |
| Test or staging that behaves like production | Its own VPS | MongoDB Atlas (own project) | S3, R2 or GCS (own bucket) | Let's Encrypt | [C](#c-production-like-test-or-staging) |
| Production on a server you run | Its own VPS | MongoDB Atlas, M10 or larger | S3, R2 or GCS | Let's Encrypt | [D](#d-production-on-a-vps) |
| Production on managed containers | Cloud Run or ECS Fargate | MongoDB Atlas | GCS or S3 | The platform's | [E](#e-production-on-cloud-run-or-fargate) |

## Settings that differ by environment

Every environment has the same three files (templates in `deploy/vps/env/`): `deploy.env` (how the stack runs), `control.env` (the app's settings) and `bootstrap.env` (the first superadmin). These are the settings to decide per environment; the [mock or live playbook](18-mock-or-live.md) explains each switch.

| Setting | dev | test | staging | production |
| --- | --- | --- | --- | --- |
| Database (`DATABASE_URL`) | `wisestack_dev` | `wisestack_test` | `wisestack_staging` | `wisestack_production` |
| `INFERENCE_MODE` | `mock` (or `live` with a small budget) | `mock` | `live`, own provider keys | `live` |
| `BILLING_MOCK_PAYMENTS` | `true` | `true` | unset | unset |
| Stripe keys | none, or test keys | test keys | test keys | live keys |
| `USE_REAL_EMAIL_SERVICE` | unset (emails go to the log) | unset | `true`, a test sending domain | `true` |
| Secrets (`BETTER_AUTH_SECRET`, `PROVIDER_CREDENTIALS_KEY`) | own | own | own | own, also in your password manager |

Never copy a secret, key or database user from one environment to another.

## A. Laptop

Follow [laptop setup](../../SETUP.md). In short:

```bash
pnpm install
deploy/ops up staging          # or dev, test, production; all four can run at once
```

`deploy/ops up` writes the environment's settings to `deploy/.local/<env>/` the first time, builds the image from your checkout, sets up the database and starts the stack. For a database outside Docker, run `deploy/ops init <env> --db host` (or `--db atlas`) first and follow [create an environment's database](00-new-database.md). To try a release before it ships: `deploy/ops up staging --ref <tag>`.

## B. Shared dev server

One Linux server (Ubuntu 22.04/24.04 or Debian 12) that the team shares for `dev` (or `test`). It follows the [VPS playbook](../../deploy/vps/README.md), with these choices:

1. **Provision.** On a LAN server that already runs other things: `sudo FIREWALL=0 bash provision.sh dev <user>`. On a fresh VPS: `sudo bash provision.sh dev`.
2. **Settings** in `~/wisestack/dev/config/`:
   - `deploy.env`: `DB_MODE=container` (or `host`), `STORAGE_MODE=container`, and `TLS_MODE=internal` on a LAN (`acme` on a VPS with a public name). `SITE_DOMAIN` is a name everyone's machine resolves to the server.
   - `control.env`: `DATABASE_URL=mongodb://mongo:27017/wisestack_dev?directConnection=true` for the in-stack database, `INFERENCE_MODE=mock`, `BILLING_MOCK_PAYMENTS=true`, and fresh secrets.
3. **Release** whatever the team is testing: `deploy/ops release dev main`, or any branch, tag or commit the server can fetch. With `TLS_MODE=internal`, give each teammate Caddy's root certificate ([how](../../deploy/vps/README.md#existing-lan-server)).
4. **Test data:** `pnpm db:seed-test-users:dev` from a checkout, or sign in as the superadmin and create orgs.

`ops check dev` reports `INFERENCE_MODE=mock` as information rather than a failure for dev and test.

## C. Production-like test or staging

The point of staging is to catch what production would hit, so build it the way production is built, only smaller:

1. Follow the [VPS playbook](../../deploy/vps/README.md) end to end on a **separate** host with `staging` (or `test`): Atlas in its own Atlas project, its own bucket and access key, Let's Encrypt on a real subdomain.
2. Use test credentials wherever money or customers are involved: Stripe **test** keys and a test webhook endpoint, a sending domain for email that reaches only your team, and provider keys with a spending cap.
3. Release the exact commit you mean to ship: `deploy/ops release staging <tag>`.
4. Work through the [staging acceptance checklist](../release/staging-acceptance.md), including a backup and restore rehearsal ([runbook 19](19-backups-and-restore.md)).

To rehearse a staging change before touching the server, run `deploy/ops up staging --ref <tag>` on a laptop: same image, same templates.

## D. Production on a VPS

Same [VPS playbook](../../deploy/vps/README.md), with `production`, and these on top:

- **Host:** its own VPS, 2 vCPU / 4 GB or more, nothing else on it.
- **Atlas:** M10 or larger (continuous backup and point-in-time restore), its own project, the VPS address as the only entry in its access list.
- **Releases:** only tags or commits that passed staging: `deploy/ops release production <tag>`.
- **Live keys:** Stripe live keys and the production webhook (`https://<domain>/api/webhooks/stripe`), email through a verified domain, provider keys with alerts on spend.
- **Backups:** a daily `deploy/ops backup production` plus a copy off the host ([runbook 19](19-backups-and-restore.md)).
- **Watch it:** an external uptime check on `https://<domain>/api/readyz`, and logs and alerts in Grafana ([runbook 22](22-monitoring-and-alerts.md)).
- **Store** `BETTER_AUTH_SECRET` and `PROVIDER_CREDENTIALS_KEY` in your password manager: losing them signs everyone out or loses saved provider keys.

## E. Production on Cloud Run or Fargate

Not yet run for real: this maps the [container contract](../../deploy/README.md#container-contract) onto each platform. Do it on staging first.

1. **Build and push** the image, with the site's public address baked in:

   ```bash
   deploy/ops image build REGISTRY/wisestack:<tag> https://app.example.com
   deploy/ops image push REGISTRY/wisestack:<tag>
   ```

2. **Settings:** put every key from [control.env.example](../../deploy/vps/env/control.env.example) and the superadmin keys from `bootstrap.env.example` in the platform's secret store (Secret Manager or AWS Secrets Manager), and add `BETTER_AUTH_URL=https://app.example.com`.
3. **Database:** MongoDB Atlas. Give the platform fixed outbound addresses (Cloud NAT on Google, a NAT gateway on AWS) and put only those in Atlas's access list.
4. **Uploads:** GCS through its S3 API with HMAC keys (`FILE_STORAGE_S3_ENDPOINT=https://storage.googleapis.com`), or S3 with an IAM task role.
5. **Processes**, all from the one image:

   | Process | Cloud Run | ECS Fargate |
   | --- | --- | --- |
   | web (`ROLE=web`, port 4321) | A service behind its HTTPS address; health check `/api/readyz` | A service behind an Application Load Balancer; target health `/api/readyz` |
   | worker (`ROLE=worker`) | A service with CPU always allocated and at least 1 instance, or a worker pool | A service with no load balancer, at least 1 task |
   | migrate (argument `migrate`, with `ENVIRONMENT=production` and `DB_MODE=atlas`) | A Cloud Run job, run before each new revision takes traffic | A one-off ECS task, run before each deploy |
   | maintenance (argument `maintenance`, `ROLE=worker`) | A Cloud Run job, executed every 5 minutes by Cloud Scheduler | A scheduled ECS task (EventBridge Scheduler), every 5 minutes |

6. **First deploy:** run migrate once (it creates the schema and the superadmin), then start web and worker. Check `https://app.example.com/api/readyz`, sign in, run a mock benchmark with `INFERENCE_MODE=mock`, then set it back to `live`.
7. **Each release:** push the new image, run migrate, then roll web and worker to it. Both drain within 8 seconds of SIGTERM, which fits Cloud Run's 10 seconds and Fargate's 30.

## After any setup

- `deploy/ops status <env>` shows every container healthy and `readyz` ok (on a platform: its health checks).
- Sign in as the superadmin, then do [platform setup](02-platform-setup.md): connect a provider, ingest models, pick default models.
- `deploy/ops smoke <env>` runs one mock Quick Compare through the gateway, web and worker (mock environments only; it adds test data).
