# Deploy WiseStackAI

One Docker image, one ops script. The image runs unchanged on a laptop, a LAN server, a VPS with Docker Compose, or a managed container platform (AWS Fargate, Google Cloud Run). No hosting provider is chosen yet; staging and production don't exist yet, so the first run of these playbooks *is* the initial setup.

## Contents

- [Shape of an environment](#shape-of-an-environment)
- [deploy/ops](#deployops)
- [Container contract](#container-contract)
- [Where to run it](#where-to-run-it)
- [Managed platforms](#managed-platforms)
- [Scaling](#scaling)
- [Database setup and migrations](#database-setup-and-migrations)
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

- **One image**, `apps/control-plane/Dockerfile`. The same image runs every role and every one-off command.
- **MongoDB** holds one database per environment, `wisestack_<env>`, including the job queue and the maintenance lease. Atlas is the default and the production choice; a LAN server can run MongoDB in the stack (`DB_MODE`).
- **Uploads** live in S3-compatible object storage shared by web and worker: AWS S3, Cloudflare R2, GCS through its S3 API, or SeaweedFS in the stack (`STORAGE_MODE=container`). No container keeps state on its disk.
- **Only web is public.** Workers and the scheduler listen on no port.
- **Staging and production are fully separate**: hosts or services, databases, buckets, secrets and domains. Never copy a secret between them.

## deploy/ops

One script for the developer and the sysadmin. Every command takes `local` (this laptop) or an environment name (`staging`, `production`, run on that environment's host). `deploy/ops help` prints this list.

| Command | Does |
| --- | --- |
| `ops up local` / `ops down local [--volumes]` | Build the image from the checkout and run the whole stack at http://localhost:8080 (web, worker, scheduler, MongoDB, SeaweedFS, mock inference). The first run creates `deploy/.local/` with fresh secrets and a superadmin login. |
| `ops check <env>` | Read-only preflight: config files, host, ports, network, storage settings, database ([vps/check-env.sh](vps/check-env.sh)) |
| `ops provision <env> [user]` | One-time VPS setup, with sudo ([vps/provision.sh](vps/provision.sh)) |
| `ops release <env> <git-ref>` | Preflight, build, back up, migrate, start, verify; rolls back on failure ([vps/release.sh](vps/release.sh)) |
| `ops rollback <env>` | Start the previous release after confirmation. Migrations are not reverted. |
| `ops status <env>` | Releases, containers, replica counts, readiness |
| `ops logs <env> [web\|worker\|scheduler\|gateway]` | JSON logs of one role or all; follows on a terminal |
| `ops scale <env> web=N worker=N` | Set replica counts (saved in `deploy.env`) and apply them |
| `ops migrate <env>` / `ops maintenance <env>` | Run a one-off command now |
| `ops reset-password <env>` | Set the superadmin's password to `SUPERADMIN_PASSWORD` from `bootstrap.env` |
| `ops smoke <env>` | One mock Quick Compare through gateway, web and worker (mock stacks only; adds test data) |
| `ops backup <env>` / `ops restore <env> <folder>` | Database dump and bucket copy; restore asks first, and stops web, worker and scheduler while it runs ([vps/backup.sh](vps/backup.sh), [vps/restore.sh](vps/restore.sh)) |
| `ops shell <env> [mongo]` | A shell in a web container, or `mongosh` on the env's database |
| `ops image build <tag> <public-url>` / `ops image push <tag>` | Build and push the image for a managed platform |

Every command prints what it will do before it changes anything.

## Container contract

What any platform needs from the image:

| | |
| --- | --- |
| **Entry point** | `node apps/control-plane/dist/runtime/main.mjs` (the image's `ENTRYPOINT`). With no argument it starts the long-running process for `ROLE`: `web`, `worker`, or `all` (both in one process). |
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
| [Laptop](#deployops): `ops up local` | **Ready.** | Try a release build, scale tests, demos. `pnpm dev:full` stays the fast inner loop. |
| [Rented VPS with Docker Compose](vps/README.md) | **Ready.** | One environment per VPS (2 vCPU / 4 GB is comfortable; 2 GB works with the swap that `provision.sh` adds). |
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

There is no data to carry over, so a new environment starts from an empty database:

1. `migrate` checks that `DATABASE_URL` points at the right database (`wisestack_staging` or `wisestack_production`, on an Atlas host when `DB_MODE=atlas`), then applies migrations and seeds.
2. On an empty database, the 44 migrations create the schema and indexes, and the seeds create the superadmin (from `bootstrap.env`), RBAC, system config, billing tiers and benchmark scenarios. A second run changes nothing.
3. Each later release runs the same command; only pending migrations and seeds apply.

Migrations are forward-only. The VPS playbook's [rollback section](vps/README.md#roll-back) explains when rolling back the image is enough and when you need to restore the database.

## Files in this folder

| File | Purpose |
| --- | --- |
| [ops](ops) | The ops script ([commands](#deployops)) |
| [compose.yaml](compose.yaml) | One environment on one Docker host: gateway, web, worker, scheduler, one-off migrate and maintenance (profile `tools`), mongo (`localdb`), SeaweedFS storage (`localstorage`) |
| [Caddyfile](Caddyfile) | HTTPS per `TLS_MODE` and load balancing across web replicas |
| [smoke.mjs](smoke.mjs) | `ops smoke`: one mock Quick Compare through the stack |
| [vps/README.md](vps/README.md) | VPS playbook: provision, configure, first release, later releases, backups, restore, rollback |
| [vps/provision.sh](vps/provision.sh) | One-time host setup (Docker, firewall unless `FIREWALL=0`, swap, deploy user, config directory) |
| [vps/check-env.sh](vps/check-env.sh) | Read-only preflight |
| [vps/env.sh](vps/env.sh) | Shared loader: finds the environment's folders, reads `deploy.env`, derives URLs, profiles and replica counts |
| [vps/release.sh](vps/release.sh) | Build a git ref, back up, migrate, start, verify, auto-rollback |
| [vps/backup.sh](vps/backup.sh) / [vps/restore.sh](vps/restore.sh) | Database dump and bucket copy, and their restore |
| [vps/env/](vps/env/) | Templates for `deploy.env`, `control.env` and `bootstrap.env` |

## Related docs

- [Deployment reference](../DeploymentGuide.md): every setting, and running without containers.
- [Runbooks](../docs/runbooks/README.md): benchmark runs and stuck jobs (08), maintenance (10), and every other workflow.
- [Staging acceptance checklist](../docs/release/staging-acceptance.md): run it before the first production cutover.
- [Production readiness](../docs/production-readiness.md): release gates and open items.
