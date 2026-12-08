# Deploy WiseStackAI

Scripts and playbooks for bringing up a new environment (staging or production) from nothing. Neither environment exists yet, so the first run of these playbooks *is* the initial setup.

## Contents

- [Shape of an environment](#shape-of-an-environment)
- [Where to run it](#where-to-run-it)
- [Database setup and migrations](#database-setup-and-migrations)
- [Files in this folder](#files-in-this-folder)
- [Related docs](#related-docs)

## Shape of an environment

```mermaid
flowchart LR
    User["Browser / API client"] -->|HTTPS| Edge["Caddy (VPS) or Fly proxy<br/>optional Cloudflare in front"]
    Edge --> CP["Control plane<br/>Astro Node server :4321"]
    CP -->|"private network, bearer token"| EP["Execution plane<br/>FastAPI :8001"]
    EP -->|"callbacks /api/internal/*"| CP
    MW["Maintenance loop"] -->|"POST /api/internal/maintenance"| CP
    CP --> DB1[("Atlas: wisestack_&lt;env&gt;")]
    EP --> DB2[("Atlas: wisestack_&lt;env&gt;_exec")]
```

- **Two images** built from this repo: `apps/control-plane/Dockerfile` (targets `runtime` and `bootstrap`) and `apps/execution-plane/Dockerfile`. They are portable between hosts.
- **MongoDB** holds two databases per environment: `wisestack_<env>` for the control plane and `wisestack_<env>_exec` for the execution plane's job store. Atlas is the default and the choice for production, with a scoped user per database. A LAN staging server can use a MongoDB container in the stack, or a `mongod` on the host (`DB_MODE`).
- **Only the control plane is public.** The execution plane, `/metrics`, and `/api/internal/*` stay on the private network. The gateway answers 404 for `/api/internal/*`.
- **Maintenance** (drift scans, webhook retries, registry refresh jobs, stale-job reconcile, file and audit retention) runs as a small loop process calling the control plane every 5 minutes.
- **Staging and production are fully separate**: separate hosts (or Fly apps), Atlas databases, users, secrets, upload storage and domains. Never copy a secret between them.

## Where to run it

| Option | Status | Use it when |
| --- | --- | --- |
| [Rented VPS with Docker Compose](vps/README.md) | **Ready.** Rehearsed end to end locally | Now. One environment per VPS (2 vCPU / 4 GB is comfortable; 2 GB works with the swap that `provision.sh` adds). Later, the same playbook works on a dedicated VM. |
| [Existing LAN server](vps/README.md#existing-lan-server) | **Ready.** Rehearsed locally with a MongoDB container, Caddy's internal certificates, and plain HTTP | Staging on a server on your network that already runs Docker. `DB_MODE=container` (or `host`), `TLS_MODE=internal` (or `off`), `FIREWALL=0`. |
| [Fly.io](fly/README.md) | Template, not yet deployed | You want managed machines, rolling deploys and no host to patch. Needs static egress IPs for the Atlas access list. |
| Cloudflare in front | DNS and proxy only | Put Cloudflare DNS, proxy and WAF in front of either option (see the VPS playbook's DNS step). |
| Cloudflare Workers / Pages | Not supported | The control plane is an Astro **Node** server using the MongoDB driver over TCP and local file storage, and the execution plane is a long-running Python service. Moving would need a Workers adapter and compatibility work. Cloudflare Containers could run the existing images later; that has not been evaluated. |

## Database setup and migrations

There is no data to carry over, so a new environment starts from an empty Atlas database:

1. The `bootstrap` container checks that `DATABASE_URL` points at the right database (`wisestack_staging` or `wisestack_production`), on an Atlas host when `DB_MODE=atlas`. It then runs `pnpm db:migrate` and `pnpm db:seed`.
2. On an empty database, the 41 migrations create the schema and indexes. The seeds then create the superadmin, RBAC, system config, billing tiers and benchmark scenarios. This was tested on December 7, 2026: a fresh database initializes cleanly, and a second run changes nothing.
3. Each later release runs the same container. Only pending migrations and seeds apply.

The migration history therefore doesn't need to be merged into a single init step, and it stays as it is. Migrations are forward-only. The VPS playbook's [rollback section](vps/README.md#roll-back) explains when rolling back the images is enough and when you need to restore the database.

## Files in this folder

| File | Purpose |
| --- | --- |
| [vps/README.md](vps/README.md) | VPS playbook: provision, configure, first release, later releases, backups, restore, rollback |
| [vps/provision.sh](vps/provision.sh) | One-time host setup (Docker, firewall unless `FIREWALL=0`, swap, deploy user, config directory) |
| [vps/check-env.sh](vps/check-env.sh) | Read-only preflight: config, host resources, software, ports, outbound network, site name, both databases |
| [vps/env.sh](vps/env.sh) | Shared loader, sourced by the scripts: finds `~/wisestack/<env>`, reads `deploy.env` (`DB_MODE`, `TLS_MODE`) and derives the URLs |
| [vps/release.sh](vps/release.sh) | Preflight, build a git ref, back up, migrate and seed, start, verify, auto-rollback; `--rollback`, `--status`, `--compose` |
| [vps/backup.sh](vps/backup.sh) | `mongodump` of both databases plus the uploads volume |
| [vps/compose.yaml](vps/compose.yaml) | Services: gateway (Caddy), control, execution, maintenance, bootstrap, and `mongo` (profile `localdb`) |
| [vps/Caddyfile](vps/Caddyfile) | HTTPS per `TLS_MODE` (Let's Encrypt, internal CA, or plain HTTP), blocks `/api/internal/*` |
| [vps/bootstrap.sh](vps/bootstrap.sh) | Database target check plus migrations and seeds (runs in the bootstrap image) |
| [vps/maintenance.mjs](vps/maintenance.mjs) | Maintenance caller (one call or `--loop`) |
| [vps/env/](vps/env/) | Templates for `~/wisestack/<env>/config/*.env` |
| [fly/README.md](fly/README.md), [fly/control.fly.toml](fly/control.fly.toml), [fly/execution.fly.toml](fly/execution.fly.toml) | Fly.io playbook and app templates |

## Related docs

- [Deployment reference](../DeploymentGuide.md): every setting for both services, and manual (non-container) deployment.
- [Execution Plane runbook](../apps/execution-plane/docs/runbook.md): drain, stuck runs, logs, rollback.
- [Staging acceptance checklist](../docs/release/staging-acceptance.md): run it before the first production cutover.
- [Production readiness](../docs/production-readiness.md): release gates and open items.
