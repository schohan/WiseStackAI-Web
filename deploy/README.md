# Deploy WiseStackAI

One Docker image, one ops script, four environments: `dev`, `test`, `staging` and `production`. The image runs unchanged on a laptop, a LAN server, a VPS with Docker Compose, or a managed container platform (AWS Fargate, Google Cloud Run), and any environment can run on any of them. No hosting provider is chosen yet; staging and production don't exist yet, so the first run of these playbooks *is* the initial setup.

## Start here

Find what you want to do, and follow that one guide.

### Set up an environment

| Where | Start with | Guide |
| --- | --- | --- |
| Your laptop | `deploy/ops up <env>` | [Laptop setup](../SETUP.md#3-run-an-environment-as-a-server-does-deployops) |
| **A server, home or rented** (the usual choice) | `deploy/server/setup.sh` and one settings file, `setup.conf` | [Runbook 21: set up a server](../docs/runbooks/21-set-up-a-server.md) |
| A server, one step at a time | `deploy/ops provision`, `check`, then `release` | [VPS playbook](vps/README.md) |
| Cloud Run or Fargate (not tried yet) | `deploy/ops image build` and `image push` | [Runbook 14, section E](../docs/runbooks/14-set-up-an-environment.md#e-production-on-cloud-run-or-fargate) |
| A host without Docker | `pnpm build`, then Node | [Run without containers](#run-without-containers) |

Not sure which shape you need (database, storage, HTTPS)? [Runbook 14](../docs/runbooks/14-set-up-an-environment.md) compares them.

### server/ or vps/?

They are two layers of the same thing, not two kinds of server. Both work on a home server, a LAN server or a rented VPS.

```mermaid
flowchart LR
    Setup["server/setup.sh<br/>sets up or updates a whole server"] --> Ops["ops<br/>one command per task"]
    Setup -->|"first run"| Provision["vps/provision.sh"]
    Ops --> Steps["vps/*.sh<br/>the steps: provision, check,<br/>release, back up, restore"]
```

| | `server/setup.sh` | `ops`, with the scripts in `vps/` |
| --- | --- | --- |
| Use it to | Set up a server, release, or change a setting | Do one task: status, logs, scale, rollback, restore |
| Settings | You edit `~/wisestack-setup/setup.conf`; it writes the files in `~/wisestack/<env>/config/` | You edit the files in `~/wisestack/<env>/config/` yourself |
| Uploads | An S3-compatible bucket only | A bucket, or storage inside the stack (`STORAGE_MODE=container`) |

- **Use `setup.sh`** unless you need uploads stored on the server itself or want to control each step.
- **Run `ops`, not the `vps/` scripts.** `ops` calls them for you. The exceptions are `provision.sh`, which you copy to a new server before it has a checkout, and `release.sh <env> --compose …`, which restarts a service or applies a changed settings file.
- **Pick one owner for the settings.** Each `setup.sh` run writes the config files again from `setup.conf`, so edits made directly in them are lost, and so are counts set with `ops scale` (set `WEB_REPLICAS` and `WORKER_REPLICAS` in `setup.conf` too). Before running `setup.sh` on a server you set up by hand, copy its settings into `setup.conf`. Don't do this if its uploads are stored inside the stack: `setup.sh` would point the app at the bucket and leave the files behind.

### Run an environment that is already up

On a server, `deploy/ops` means `~/wisestack/<env>/current/deploy/ops`, run as the deploy user.

| Task | Server set up with `setup.sh` | Server set up by hand |
| --- | --- | --- |
| Release the latest code | `bash ~/wisestack-setup/setup.sh` | `deploy/ops release <env> main` |
| Release a tag or commit | Set `GIT_REF` in `setup.conf`, run `setup.sh` | `deploy/ops release <env> <tag>` |
| Change a setting | Edit `setup.conf`, run `setup.sh` | Edit the file in `config/`, then `~/wisestack/<env>/current/deploy/vps/release.sh <env> --compose up -d --wait` |
| Undo a release | `deploy/ops rollback <env>`, then set `GIT_REF` to that commit, or the next run releases the latest again | `deploy/ops rollback <env>` |

**Changing the site's address** (`SITE_DOMAIN`, or `TLS_MODE` to or from `off`) needs a rebuild, because the address is built into the image. `setup.sh` notices and rebuilds. On a server set up by hand, run `deploy/ops release <env> <commit>` instead; the live commit works.

These are the same on both:

| Task | Command | Guide |
| --- | --- | --- |
| See if it's healthy | `deploy/ops health <env>` | [Runbook 26](../docs/runbooks/26-routine-checks.md) |
| Stop, start or restart it | `deploy/ops stop <env>`, `start`, `restart` | [Runbook 24](../docs/runbooks/24-release-stop-start.md) |
| Prove a backup can be restored | `deploy/ops rehearse <env>` | [Runbook 23](../docs/runbooks/23-rehearse-a-restore.md) |
| Save or replace a secret | `deploy/ops secrets <env> …` | [Runbook 25](../docs/runbooks/25-secrets.md) |
| Rebuild a lost server | `deploy/server/recover.sh`, then `setup.sh` | [Runbook 27](../docs/runbooks/27-rebuild-a-lost-server.md) |
| Read logs | `deploy/ops logs <env>` | [Runbook 17](../docs/runbooks/17-logs.md) |
| Follow one failing request | `deploy/ops trace <env> <id>` | [Runbook 16](../docs/runbooks/16-trace-a-request.md) |
| Back up or restore | `deploy/ops backup <env>`, `deploy/ops restore <env> <folder>` | [Runbook 19](../docs/runbooks/19-backups-and-restore.md) |
| Connect Grafana, or answer an alert | `deploy/ops alerts <env> <grafana-url>` | [Runbook 22](../docs/runbooks/22-monitoring-and-alerts.md) |
| Switch between mock and live models | Change the `INFERENCE_MODE` setting, as above | [Runbook 18](../docs/runbooks/18-mock-or-live.md) |
| Rerun database migrations and seeds (each release does this) | `deploy/ops migrate <env>` | [Runbook 00](../docs/runbooks/00-new-database.md) |

Before the first production release, work through the [staging acceptance checklist](../docs/release/staging-acceptance.md).

## Reference

- [Shape of an environment](#shape-of-an-environment)
- [deploy/ops](#deployops)
- [Container contract](#container-contract)
- [Where to run it](#where-to-run-it)
- [Managed platforms](#managed-platforms)
- [Scaling](#scaling)
- [Database setup and migrations](#database-setup-and-migrations)
- [Run without containers](#run-without-containers)
- [Files in this folder](#files-in-this-folder)
- [Related docs](#related-docs)

## Shape of an environment

```mermaid
flowchart LR
    User["Browser / API client"] -->|HTTPS| Edge["Caddy (compose) or the platform's load balancer"]
    Edge --> Web["web × N<br/>ROLE=web, :4321"]
    Web -->|"queues jobs"| DB[("MongoDB wisestack_&lt;env&gt;<br/>data, job queue, leases")]
    W["worker × N<br/>ROLE=worker"] -->|"claims jobs"| DB
    W -->|HTTPS| LLM["Model providers"]
    S["scheduler<br/>`maintenance` every 5 min"] --> DB
    Web --> Obj[("S3-compatible storage<br/>uploads")]
    W --> Obj
```

- **One image**, `Dockerfile`. The same image runs every role and every one-off command.
- **MongoDB** holds one database per environment, `wisestack_<env>`, including the job queue and the maintenance lease. Atlas is the default and the production choice; MongoDB can also run outside Docker on the host, or inside the stack (`DB_MODE`). See [create an environment's database](../docs/runbooks/00-new-database.md).
- **Uploads** live in S3-compatible object storage shared by web and worker: AWS S3, Cloudflare R2, GCS through its S3 API, or SeaweedFS in the stack (`STORAGE_MODE=container`). No container keeps state on its disk.
- **Only web is public.** Workers and the scheduler listen on no port.
- **Staging and production are fully separate**: hosts or services, databases, buckets, secrets and domains. Never copy a secret between them.

## deploy/ops

One script for the developer and the sysadmin. Every command takes an environment: `dev`, `test`, `staging` or `production` (aliases `local`, `e2e`, `stage`, `prod`). On a laptop, each environment's settings live in `deploy/.local/<env>/` and all four can run side by side; on a server they live in `~/wisestack/<env>/config/` ([vps/environment.sh](vps/environment.sh) finds them). `deploy/ops help` prints this list.

| Command | Does |
| --- | --- |
| `ops init <env> [--db container\|host\|atlas] [--live]` | Laptop: write the environment's settings to `deploy/.local/<env>/` with fresh secrets and a superadmin login. `--db` picks where MongoDB runs (default: this laptop's `mongod`, shared by every env, a database each); `--live` calls real providers (default: mock). |
| `ops up <env> [--ref <git-ref>]` / `ops down <env> [--volumes]` | Laptop: build the image from the checkout (or a commit), set up the database and run the whole stack (gateway, web, worker, scheduler, MongoDB, SeaweedFS). dev is at http://localhost:8080, test at http://test.localhost:8081, staging at http://staging.localhost:8082, production at http://production.localhost:8083. `up` runs `init` first if needed. See [laptop setup](../SETUP.md#3-run-an-environment-as-a-server-does-deployops). |
| `ops db init <env>` | Create or update the database: migrations, seeds, first superadmin. In a container when MongoDB is in the stack, otherwise on this machine with Node ([scripts/initdb](../scripts/initdb)). Setting up MongoDB itself, and `DB_MODE` with its matching `DATABASE_URL`: [create an environment's database](../docs/runbooks/00-new-database.md). |
| `ops check <env>` | Read-only preflight: config files, host, ports, network, storage settings, database ([vps/check-env.sh](vps/check-env.sh)). On a laptop, the settings files only; `ops up` runs that first and stops on a failure. |
| `ops provision <env> [user]` | One-time server setup, with sudo ([vps/provision.sh](vps/provision.sh)) |
| `ops release <env> <git-ref>` | Preflight, build, back up, migrate, start, verify; rolls back on failure ([vps/release.sh](vps/release.sh)) |
| `ops rollback <env>` | Start the previous release after confirmation. Migrations are not reverted. |
| `ops status <env>` | Releases, containers, replica counts, readiness |
| `ops logs <env> [web\|worker\|scheduler\|gateway]` | JSON logs of one role or all; follows on a terminal |
| `ops trace <env> <request-id>` | One request end to end, through web, queue and worker, from the log files; `--errors` lists what went wrong ([runbook 16](../docs/runbooks/16-trace-a-request.md)) |
| `ops scale <env> web=N worker=N` | Set replica counts (saved in `deploy.env`) and apply them |
| `ops migrate <env>` / `ops maintenance <env>` | Run a one-off command now |
| `ops reset-password <env>` | Set the superadmin's password to `SUPERADMIN_PASSWORD` from `bootstrap.env` |
| `ops smoke <env>` | One mock Quick Compare through gateway, web and worker (mock stacks only; adds test data) |
| `ops backup <env>` / `ops restore <env> <folder>` | Database, bucket and encrypted settings, with checksums; restore checks the backup, asks first, stops web, worker and scheduler, and backs up what it replaces ([vps/backup.sh](vps/backup.sh), [vps/restore.sh](vps/restore.sh)) |
| `ops backup <env> --schedule ['m h * * *']` / `ops offsite <env> list\|fetch <name>` | Nightly backups in the user's crontab; off-site copies in the bucket named by `backup.env` ([vps/offsite.sh](vps/offsite.sh)) |
| `ops rehearse <env> [<backup>] [--local]` | Restore a backup into a throwaway copy and start the app on it; live data isn't changed ([vps/rehearse.sh](vps/rehearse.sh), [runbook 23](../docs/runbooks/23-rehearse-a-restore.md)) |
| `ops secrets <env> passphrase\|check\|rotate auth\|rotate keys` | Show or check the secrets to keep elsewhere, and replace them ([vps/secrets.sh](vps/secrets.sh), [runbook 25](../docs/runbooks/25-secrets.md)) |
| `ops health <env>` | App, jobs, disk, memory and backups in one list; exit 1 on a failure ([vps/health.sh](vps/health.sh)) |
| `ops stop <env>` / `ops start <env>` / `ops restart <env> [role]` | Stop, start (also applies changed settings) or restart, waiting until healthy |
| `ops alerts <env> <grafana-url>` | Create or update the environment's alerts in Grafana ([monitoring/alerts.mjs](monitoring/alerts.mjs), [runbook 22](../docs/runbooks/22-monitoring-and-alerts.md)) |
| `ops tenant <env> <org-id> [--delete]` | Count one organization's database records, or delete them for good once it is suspended (asks first; [scripts/tenant-data.js](../scripts/tenant-data.js), [runbook 12](../docs/runbooks/12-org-suspension-and-deletion.md#delete-a-tenants-data-for-good)) |
| `ops shell <env> [mongo]` | A shell in a web container, or `mongosh` on the env's database |
| `ops image build <tag> <public-url>` / `ops image push <tag>` | Build and push the image for a managed platform |

Every command prints what it will do before it changes anything.

## Container contract

What any platform needs from the image:

| | |
| --- | --- |
| **Entry point** | `node dist/runtime/main.mjs` (the image's `ENTRYPOINT`). With no argument it starts the long-running process for `ROLE`: `web`, `worker`, or `all` (both in one process). |
| **One-off commands** | `migrate` checks the database target, then applies migrations and seeds. `maintenance` runs one maintenance pass. `reset-password` sets the superadmin's password from `SUPERADMIN_EMAIL`/`SUPERADMIN_PASSWORD`. `check-env [command]` checks the settings only. Each exits when done. |
| **Settings** | Environment variables only ([vps/env/control.env.example](vps/env/control.env.example)). Every command checks its settings first and exits 1 naming any that are missing or wrong. |
| **Port** | `web` listens on `$PORT` (default 4321). |
| **Health** | Liveness `GET /api/healthz`: 200 while the process runs. Readiness `GET /api/readyz`: 200 once MongoDB answers, 503 before. Compose's healthcheck uses readiness; use the same paths for platform health checks. Workers have no port: healthy while the process runs. |
| **Logs** | JSON lines on stdout. No log files in the image. |
| **Shutdown** | On SIGTERM, web stops taking connections and gives open requests 8 s; workers finish or hand back their jobs within 8 s. That fits Cloud Run's 10 s limit; Fargate allows 30 s. A job handed back resumes on another worker. |
| **State** | None on local disk. Uploads go to S3-compatible storage (`FILE_STORAGE_PROVIDER=s3`; `FILE_STORAGE_S3_ENDPOINT` for non-AWS stores). |
| **Maintenance** | `maintenance` holds a lease in MongoDB, so overlapping runs skip instead of doubling up. Schedule it every 5 minutes with the platform's own tool. |

## Where to run it

| Option | Status | Use it when |
| --- | --- | --- |
| [Laptop](../SETUP.md): `ops up <env>` | **Ready.** | Any environment as a server runs it, side by side: release builds, scale tests, demos, rehearsing a staging or production change. `pnpm dev:full` stays the fast inner loop. |
| [Rented VPS with Docker Compose](../docs/runbooks/21-set-up-a-server.md#on-a-rented-server) | **Ready.** | One environment per VPS (2 vCPU / 4 GB is comfortable; 2 GB works with the swap that `provision.sh` adds). |
| [Existing LAN server](vps/README.md#existing-lan-server) | **Ready.** | Staging on a server on your network that already runs Docker: `DB_MODE=container`, `STORAGE_MODE=container`, `TLS_MODE=internal` (or `off`), `FIREWALL=0`. |
| [Managed containers](#managed-platforms) (AWS Fargate, Google Cloud Run) | Not set up; no provider chosen | Rolling deploys and no host to patch. `ops image build` and `ops image push` hand the image over. |
| Cloudflare in front | DNS and proxy only | Put Cloudflare DNS, proxy and WAF in front of any option. |
| Cloudflare Workers / Pages | Not supported | The app is an Astro **Node** server using the MongoDB driver over TCP, and workers are long-running processes. |

## Managed platforms

Provider-specific config waits until a provider is picked, and then stays a thin layer over the [container contract](#container-contract).

- **Services:** run the image twice, `ROLE=web` behind the platform's load balancer and `ROLE=worker` with no ingress. Run `migrate` as a one-off task before each release, and `maintenance` on a 5-minute schedule.
  - **AWS:** two ECS Fargate services; `migrate` as a one-off ECS task; `maintenance` with EventBridge Scheduler running an ECS task. A Fargate service has CPU whether or not a request is in flight, which the worker needs.
  - **Google Cloud:** Cloud Run service for web; the worker needs CPU with no request in flight, so give it instance-based billing ("CPU always allocated") with min instances 1, or run it as a worker pool; `migrate` and `maintenance` as Cloud Run jobs, the latter triggered by Cloud Scheduler.
- **Database:** Atlas's IP access list needs the platform's static egress IPs (a NAT gateway on AWS, Cloud NAT on Google).
- **Storage:** S3 on AWS (an IAM task role instead of keys works); GCS through its S3 API with HMAC keys (`FILE_STORAGE_S3_ENDPOINT=https://storage.googleapis.com`).
- **Settings:** the platform's secret store, mapped to the variables in [control.env.example](vps/env/control.env.example). `BETTER_AUTH_URL` is the public URL; the image must be built with the same URL (`ops image build <tag> <public-url>`).

## Scaling

| Role | Scales on | Compose | Managed platform |
| --- | --- | --- | --- |
| web | Concurrent requests | `ops scale <env> web=N`; Caddy re-resolves `web` every 5 s and spreads requests | Fargate service auto scaling on request count; Cloud Run concurrency and max instances |
| worker | Queued jobs (`jobQueue`, status `queued`) | `ops scale <env> worker=N`; each claims up to `WORKER_CONCURRENCY` jobs (default 4) | Scale on queue depth (a custom metric from the job queue); keep at least 1 |

Nothing in either role is held per process: sessions, job state, leases, cancel flags and live updates all go through MongoDB. Open pages get job updates from whichever web replica serves them. There is no autoscaling on the VPS.

## Database setup and migrations

There is no data to carry over, so a new environment starts from an empty database. [Create an environment's database](../docs/runbooks/00-new-database.md) covers every place MongoDB can run, with and without Docker.

1. `migrate` (and `ops db init`, `pnpm initdb`) checks that `DATABASE_URL` points at the right database (`wisestack_staging` or `wisestack_production`, on an Atlas host when `DB_MODE=atlas`), then applies migrations and seeds.
2. On an empty database, the migrations create the schema and indexes, and the seeds create the superadmin (from `bootstrap.env`), RBAC, system config, billing tiers and benchmark scenarios. A second run changes nothing.
3. Each later release runs the same command; only pending migrations and seeds apply.

Migrations are forward-only. The VPS playbook's [rollback section](vps/README.md#roll-back) explains when rolling back the image is enough and when you need to restore the database.

## Run without containers

The image is the supported path, but the app is one Node program and runs without Docker on any host with Node.js 24 and pnpm 10.

**Database.** Create it and the first superadmin as [create an environment's database](../docs/runbooks/00-new-database.md) describes: `pnpm initdb <env>` from a checkout, with the environment's settings in `~/wisestack/<env>/config/` or a root `.env.<env>` file.

**Settings.** The same variables as in a container ([control.env.example](vps/env/control.env.example)), in a restricted file (mode 600) such as `~/wisestack/production/config/control.env`, or from your platform's secret store:

- Always: `DATABASE_URL`, `BETTER_AUTH_URL` (the public HTTPS origin, such as `https://app.example.com`) and `BETTER_AUTH_SECRET` (`openssl rand -hex 32`; never reuse it across environments).
- Saved provider connections: `PROVIDER_CREDENTIALS_KEY` (`openssl rand -base64 32`). The worker reads the saved credentials for each model call; no key is stored with a queued job.
- Uploads: `FILE_STORAGE_PROVIDER=s3`, `FILE_STORAGE_S3_BUCKET` and the access keys (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`), or the host's IAM role. For Cloudflare R2, GCS (HMAC keys) or a self-hosted store, also set `FILE_STORAGE_S3_ENDPOINT`; path-style addressing is then on by default (`FILE_STORAGE_S3_FORCE_PATH_STYLE`). Web stores files and the worker reads them, so both use the same bucket. Local-disk storage (`FILE_STORAGE_PROVIDER=local`) is for development and `ROLE=all`; web and worker refuse it in production.
- Golden synthesis: `FEATURE_GOLDEN_SYNTHESIS=true`, and either a platform model chosen in Platform Ops or `SYNTHESIS_INFERENCE_ID` as the fallback.

**Processes.** `ROLE` picks what a process runs: `web` (pages and API, the default), `worker` (queued jobs) or `all` (both). Run one or more of each from the same build and settings; any number share one database.

- `WORKER_CONCURRENCY` is how many jobs one worker runs at once (default 4).
- Quick Compare, Quick Prompt, golden synthesis, benchmarks and drift re-checks run in the worker. `INFERENCE_MODE` is `live` (call providers; the default in production) or `mock` (sample output, no calls; the default elsewhere). A built release always counts as production; set `INFERENCE_MODE=mock` to run one without calling providers. In mock mode benchmarks still run the real scoring, against a deterministic mock model.
- Live calls use the org's provider connections, or `OPENROUTER_API_KEY` for OpenRouter models. `OPENROUTER_TIMEOUT_MS` (default 60000) bounds one call and `OPENROUTER_CHAT_URL` overrides the endpoint.
- `LLM_OVERRIDE_URL` (`pnpm dev` and the `dev` and `test` environments only; refused when `ENVIRONMENT` is anything else) sends every model call to one local OpenAI-compatible server and turns live mode on. `LLM_OVERRIDE_TIMEOUT_MS` defaults to 600000.

**Build and start.** Build with the public origin baked into the browser bundle (`PUBLIC_BETTER_AUTH_URL`, the same as `BETTER_AUTH_URL`), then keep only the runtime packages:

```bash
pnpm install --frozen-lockfile
PUBLIC_BETTER_AUTH_URL=https://app.example.com pnpm build
pnpm install --frozen-lockfile --prod
```

Start from the repository root; `dist/runtime/main.mjs` starts the web server, a worker or both:

```bash
NODE_ENV=production ROLE=web HOST=127.0.0.1 PORT=4321 \
  node --env-file=$HOME/wisestack/production/config/control.env dist/runtime/main.mjs
NODE_ENV=production ROLE=worker \
  node --env-file=$HOME/wisestack/production/config/control.env dist/runtime/main.mjs
```

Run both under a service manager that restarts them and collects stdout. A job whose worker stops is taken over by another once its lease runs out. Put an HTTPS reverse proxy in front of web that keeps the public host and forwards the scheme; bind Node to a private interface when the proxy runs elsewhere.

**Every release:** `node dist/runtime/main.mjs migrate` (or `pnpm initdb <env>`) applies pending migrations and seeds before the new build starts.

**Scheduled work** (drift scans, webhook retries, registry refreshes, stale-job reconcile, file and audit retention): run `node dist/runtime/main.mjs maintenance` every 5 minutes from a systemd timer, cron or the platform's scheduler. A database lease stops two passes from overlapping.

**Settings check.** Every process checks its settings at start and exits naming what is missing; `main.mjs check-env web` (or `worker`, `migrate`, `maintenance`) runs the check alone.

**Verify.** `curl -fsS http://127.0.0.1:4321/api/readyz`, then sign in as the superadmin and run a mock benchmark: it completes only if a worker takes jobs. Platform Ops (`/app/admin/ops`) lists queued and running jobs under Workers.


## Files in this folder

| File | Purpose |
| --- | --- |
| [ops](ops) | The ops script ([commands](#deployops)) |
| [compose.yaml](compose.yaml) | One environment on one Docker host: gateway, web, worker, scheduler, one-off migrate and maintenance (profile `tools`), mongo (`localdb`), SeaweedFS storage (`localstorage`) |
| [Caddyfile](Caddyfile) | HTTPS per `TLS_MODE` and load balancing across web replicas |
| [smoke.mjs](smoke.mjs) | `ops smoke`: one mock Quick Compare through the stack |
| [server/setup.sh](server/setup.sh) | Sets up or updates one environment on a server from one settings file, using `ops` and `vps/` ([server/setup.conf.example](server/setup.conf.example), [runbook 21](../docs/runbooks/21-set-up-a-server.md)) |
| [monitoring/config.alloy](monitoring/config.alloy) | What the `monitor` container sends to Grafana (`MONITORING=1`, compose profile `monitoring`) |
| [monitoring/alerts.mjs](monitoring/alerts.mjs) | The alerts, loaded by `ops alerts` |
| [vps/README.md](vps/README.md) | VPS playbook, the same steps by hand: provision, configure, first release, later releases, backups, restore, rollback |
| [vps/provision.sh](vps/provision.sh) | One-time host setup (Docker, firewall unless `FIREWALL=0`, swap, deploy user, config directory) |
| [vps/check-env.sh](vps/check-env.sh) | Read-only preflight |
| [vps/environment.sh](vps/environment.sh) | Environment names and aliases, and where each environment's settings live |
| [vps/env.sh](vps/env.sh) | Shared loader: finds the environment's folders, reads `deploy.env`, derives URLs, profiles and replica counts |
| [vps/release.sh](vps/release.sh) | Build a git ref, back up, migrate, start, verify, auto-rollback |
| [vps/backup.sh](vps/backup.sh) / [vps/restore.sh](vps/restore.sh) | Database dump and bucket copy, and their restore |
| [vps/backup-files.sh](vps/backup-files.sh) | What a backup folder holds, how it is checked, and the lock that keeps two operations apart |
| [vps/rehearse.sh](vps/rehearse.sh), [vps/secrets.sh](vps/secrets.sh), [vps/health.sh](vps/health.sh) | `ops rehearse`, `ops secrets`, `ops health` |
| [restored-data.mjs](restored-data.mjs) | Checks a restored database, and re-encrypts saved provider keys |
| [server/recover.sh](server/recover.sh) | Gets a lost server's settings back from its off-site backup |
| [vps/offsite.sh](vps/offsite.sh) | Off-site copies of backups: upload, list, fetch |
| [vps/env/](vps/env/) | Templates for `deploy.env`, `control.env` and `bootstrap.env`, and the optional `backup.env` and `monitoring.env` |

## Related docs

- [Laptop setup](../SETUP.md): the tools, `pnpm dev:full`, and any environment on a laptop.
- [Create an environment's database](../docs/runbooks/00-new-database.md): MongoDB on the host, on Atlas or in the stack.
- [Runbooks](../docs/runbooks/README.md): benchmark runs and stuck jobs (08), maintenance (10), and every other workflow.
- [Staging acceptance checklist](../docs/release/staging-acceptance.md): run it before the first production cutover.
- [Production readiness](../docs/production-readiness.md): release gates and open items.
