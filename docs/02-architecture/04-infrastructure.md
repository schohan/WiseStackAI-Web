# Local development and operations

## Run locally

1. Install the workspace dependencies with `pnpm install`. Configure local MongoDB with `DATABASE_URL`, and set `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` for the local app. See [auth setup](../../README-AUTH.md) and [database configuration](../../apps/control-plane/src/lib/db-config.ts).
2. Run `pnpm db:migrate` and `pnpm db:seed` against the local database. Supply `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` to the seed command if you need Platform Ops access.
3. For web plus the TypeScript mock, run `pnpm dev:full`. The default web URL is `http://localhost:4321` and the default backend URL is `http://localhost:8001`. The web process resolves `BENCHMARK_BACKEND_URL` before `EXECUTION_PLANE_URL`. Match `INTERNAL_SERVICE_TOKEN` across both processes.
4. For Python, follow the [service setup](../../apps/execution-plane/README.md), then run `pnpm dev` and `pnpm bg:py` in separate terminals. Reserve the backend port for one process. The Python example starts in mock inference mode.

Useful checks are `pnpm test:run`, `pnpm test:contracts`, `pnpm check:isolation`, and `pnpm test:bg:py` after setting up the Python environment. See [scripts](../../package.json) and the [Python CI workflow](../../.github/workflows/python-api.yml).

## Deployment boundaries

The Astro Node adapter builds a standalone server with `pnpm build`. The Python service has its own [Dockerfile](../../apps/execution-plane/Dockerfile) and [.env.production.example](../../apps/execution-plane/.env.production.example). Use a durable MongoDB deployment with a separate execution database and credentials. The Python runbook describes a single Uvicorn worker with MongoDB, plus drain, restart, and rollback procedures. Live provider modes require the appropriate provider configuration and `EXEC_JOB_SEAL_KEY`.

To stand up staging or production, follow the [deployment playbooks](../../deploy/README.md). See [production readiness](../production-readiness.md) for the release gates and cutover checks.

For production settings and recovery commands, use the [Execution Plane runbook](../../apps/execution-plane/docs/runbook.md).

## Triage a stuck job

```mermaid
flowchart TD
    Start["Open Platform Ops and find the Control Plane run"] --> Job["Identify the backend job ID"]
    Job --> Live{"Does /healthz respond?"}
    Live -->|No| Process["Check process, backend URL, and network"]
    Live -->|Yes| Ready{"Does /readyz return success?"}
    Ready -->|No| Database["Check Execution Plane job database"]
    Ready -->|Yes| State{"Does the backend have the job?"}
    State -->|No| Missing["Check submission errors and reconciliation logs"]
    State -->|Yes| Detail{"Has the backend finished?"}
    Detail -->|No| Work["Check lease, progress, and provider errors"]
    Detail -->|Yes| Reconcile["Check Control Plane polling and benchmark callbacks"]
```

- Use [Platform Ops](../00-product/platform-ops.md) for the Control Plane record and the backend view. Record the tenant and job IDs before opening logs. Benchmarks use the same ID in both planes. `/healthz` checks the process and `/readyz` checks job storage.
- Use `/app/admin/logs` for correlated workflow logs when file logging and a shared log directory are configured. See the [runbook](../../apps/execution-plane/docs/runbook.md#workflow-logs) for file and Splunk settings.
- Use `/app/admin/jobs` for registry refresh scheduling and [ingestion operations](../features/model-ingestion/ops.md) for staged catalog failures.
