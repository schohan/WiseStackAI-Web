# Local Infrastructure — `infra/`

This archived proposal describes a planned Compose stack. See the [local development and operations guide](../02-architecture/04-infrastructure.md) for the current setup.

## Purpose

Compose the full 4-bucket stack for local development and CI. Defines the network, the service topology, env wiring, and the reproducible up/down workflow. Production deployment lives elsewhere (`docs/02-architecture/04-infrastructure.md`); this folder is only about local + CI parity.

## Why this exists

Once the platform is split into TS Control Plane + Python Execution Plane + Sandbox + Redis + Mongo, "just run `pnpm dev`" no longer works. A single source of truth for the local stack prevents drift between contributor laptops and CI.

## Cross-project boundary

> The Python services (`execution-plane`, `sandbox-runtime`) are **owned by a separate project** (`wisestackai-api`). This compose file references their published Docker images by tag (`wisestack/execution-plane:<tag>`, `wisestack/sandbox:<tag>`); we never build them from source here.
>
> Contributors who need to iterate on the Python side should run the Python project locally and point `EXECUTION_PLANE_URL` at their dev instance via `docker-compose.override.yml`. The web stack remains usable on its own with the published Python image.

## Dependencies

- Docker (Engine 24+) and Docker Compose v2.
- Redis 7+ (BullMQ requirement).
- MongoDB 7+ (existing requirement).
- Python 3.12+ image for the Execution Plane and Sandbox base.

## File Layout

```
infra/
├── design.md                         # this file
├── docker-compose.yml                # full local stack
├── docker-compose.override.yml       # contributor overrides (gitignored example)
├── env/
│   ├── web.env.example               # Astro / Control Plane envs
│   ├── execution-plane.env.example   # FastAPI envs
│   ├── sandbox.env.example           # sandbox base envs
│   └── shared.env.example            # secrets shared across services (INTERNAL_SERVICE_TOKEN)
├── redis/
│   └── redis.conf                    # appendonly + max-memory tuning for local
├── scripts/
│   ├── stack-up.sh                   # docker compose up + wait-for-health
│   ├── stack-down.sh                 # docker compose down -v (destructive; prompts)
│   ├── reset-db.sh                   # drops mongo + redis state
│   └── seed-stack.sh                 # runs migrations + seeds against the local stack
└── README.md                         # quick-start + troubleshooting
```

## Service Topology

```
┌──────────────────────────────────────────────────────────────┐
│ docker-compose network: wisestack_local                      │
│                                                              │
│  web (Astro)  ────►  mongo  ◄────  execution-plane (FastAPI) │
│       │                ▲                  │                  │
│       │                │                  ▼                  │
│       └─►  redis  ◄────┴──────  sandbox-runtime (image)      │
└──────────────────────────────────────────────────────────────┘
```

- `web` — exposes `4321` (Astro dev/SSR).
- `mongo` — exposes `27017` (host-only).
- `redis` — exposes `6379` (host-only).
- `execution-plane` — exposes `8001` (FastAPI; **not** exposed to host in prod, but exposed locally for debugging).
- `sandbox-runtime` — image only; not a long-running service. The Execution Plane spawns containers from this image on demand.

## Service Definitions (high-level — see `docker-compose.yml`)

| Service | Image | Source | Depends On | Healthcheck |
|---------|-------|--------|------------|-------------|
| `mongo` | `mongo:7` | upstream | — | `mongosh --eval 'db.runCommand({ ping: 1 })'` |
| `redis` | `redis:7-alpine` | `infra/redis/` (config volume) | — | `redis-cli ping` |
| `web` | local build | `.` (this repo) | mongo, redis | `curl -fsSL localhost:4321/api/health` |
| `eval-worker` | local build | `.` (this repo) | redis, execution-plane | `pgrep -f eval-worker` |
| `execution-plane` | `wisestack/execution-plane:<tag>` | **`wisestackai-api` project (external)** — pulled from registry | redis (network reachability) | `curl -fsSL localhost:8001/healthz` |
| `sandbox-runtime` | `wisestack/sandbox:<tag>` | **`wisestackai-api` project (external)** — pulled from registry; image-only | — | n/a (consumed by execution-plane via `docker run`) |

The `execution-plane` and `sandbox-runtime` images are **not** built from source by this compose file. They are pulled from the registry and pinned by tag in `infra/env/shared.env` (`EXECUTION_PLANE_IMAGE_TAG`, `SANDBOX_IMAGE_TAG`).

## Env Variables (Cross-Service)

| Var | Set on | Purpose |
|-----|--------|---------|
| `DATABASE_URL` | web, eval-worker | MongoDB URI |
| `REDIS_URL` | web, eval-worker | BullMQ |
| `EXECUTION_PLANE_URL` | web, eval-worker | HTTP base URL for Python service |
| `INTERNAL_SERVICE_TOKEN` | all services | Shared bearer for service-to-service calls |
| `CONTROL_PLANE_CALLBACK_URL` | execution-plane | Where to POST status updates / results |
| `SANDBOX_IMAGE_TAG` | execution-plane | Image to spawn for sandbox runs |
| `SANDBOX_NETWORK` | execution-plane | Docker network name (defaults to `none` for isolation) |

`env/*.env.example` files document every var per service. Real secrets land in `infra/env/*.env` (gitignored).

## Method-Level Detail

This folder is config + scripts; the only "methods" are shell scripts. Their contracts:

| Script | Inputs | Outputs | Notes |
|--------|--------|---------|-------|
| `scripts/stack-up.sh` | `--profile=full|web-only|exec-only` | exit 0 on healthy | waits up to 60s for healthchecks, prints URLs. |
| `scripts/stack-down.sh` | `--volumes` (optional) | exit 0 | prompts before destroying volumes unless `-y`. |
| `scripts/reset-db.sh` | none | exit 0 | drops mongo `wisestackai` DB + flushes redis. |
| `scripts/seed-stack.sh` | none | exit 0 | runs `npx tsx apps/control-plane/src/lib/db/run-migrations.ts && npx tsx apps/control-plane/src/lib/db/run-seeds.ts` against the compose-managed mongo. |

## Production / Staging

Out of scope for this folder. Production uses Fly.io / Render / K8s as documented in `docs/02-architecture/04-infrastructure.md`. The contracts that matter here — service URLs, secrets, healthchecks — must remain identical between this compose file and the production manifests.

## Open Questions

- Whether to bake the eval-worker into the `web` container or keep it as a separate service. Default: separate service (cleaner restarts; matches prod scaling).
- Whether to use Docker-in-Docker for sandbox spawning, or mount the host Docker socket. Default: mount socket locally with a warning; in prod use a dedicated sandbox host or K8s Jobs. (This is a Python-project decision; we just need to know what `EXECUTION_PLANE_URL` to point at.)
- Image registry: GHCR vs ECR vs a public Docker Hub tag during MVP. Default: a public `wisestack/execution-plane` tag while contracts churn; flip to ECR when production traffic starts.

## Working with a local Python checkout

If a contributor needs to develop the Python side and the web side simultaneously:

```yaml
# infra/docker-compose.override.yml
services:
  execution-plane:
    image: ""
    build: ../wisestackai-api/services/execution-plane
```

The override is intentionally not committed; document this pattern in `infra/README.md`.
