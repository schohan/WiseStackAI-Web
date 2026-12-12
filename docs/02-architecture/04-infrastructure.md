# Local development and operations

## Run locally

1. Install the workspace dependencies with `pnpm install`. Configure local MongoDB with `DATABASE_URL`, and set `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` for the local app. See [auth setup](../../README-AUTH.md) and [database configuration](../../apps/control-plane/src/lib/db-config.ts).
2. Run `pnpm db:migrate` and `pnpm db:seed` against the local database. Supply `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` to the seed command if you need Platform Ops access.
3. Run `pnpm dev:full` for the web app (`http://localhost:4321`) and a job worker, with mock inference. `pnpm dev:full:live` calls providers; set `LLM_OVERRIDE_URL` to send every call to a local OpenAI-compatible server instead. `pnpm dev` alone starts only the web app, and queued jobs wait until `pnpm dev:worker` runs.

Useful checks are `pnpm test:run`, `pnpm exec tsc --noEmit -p apps/control-plane` and `pnpm build`. See [scripts](../../package.json) and the [web CI workflow](../../.github/workflows/web.yml).

## Deployment boundaries

`pnpm build` produces one Node build; `dist/runtime/main.mjs` runs it as `ROLE=web`, `worker` or `all`. The [Dockerfile](../../apps/control-plane/Dockerfile) packages it as one image. Web and workers share one MongoDB database, which holds the job queue, and one S3-compatible bucket for uploads. Any number of web replicas can serve requests; sign-in rate limits, live updates and cancel go through MongoDB. A scheduled `main.mjs maintenance` pass (under a database lease) does the periodic work. Run any number of workers: they claim jobs with leases, and a job whose worker stops is taken over once its lease expires. Live inference needs provider connections (or `OPENROUTER_API_KEY`) and `PROVIDER_CREDENTIALS_KEY`.

To run the whole stack on your machine (gateway, two roles, scheduler, MongoDB, S3 storage), run `deploy/ops up local`. To stand up staging or production, follow the [deployment playbooks](../../deploy/README.md). See [production readiness](../production-readiness.md) for the release gates and cutover checks, and the [runbooks](../runbooks/README.md) for each workflow.

## Triage a stuck job

```mermaid
flowchart TD
    Start["Open Platform Ops → Job queue and find the job"] --> Status{"Job status?"}
    Status -->|queued, not moving| Workers{"Workers section: jobs running anywhere?"}
    Workers -->|No| NoWorker["Start or restart a worker; check its logs"]
    Workers -->|Yes| Busy["Workers are busy: wait, or add workers / WORKER_CONCURRENCY"]
    Status -->|running| Lease{"Lease expired?"}
    Lease -->|Yes| Takeover["The worker died; another takes it over. None running? Start one"]
    Lease -->|No| Work["Check the run's progress, provider errors and logs"]
    Status -->|failed| Error["Read Last error; the run is failed and refunded"]
    Status -->|completed, run still active| Reconcile["Open the run: reading it reconciles it with its job"]
```

- Platform Ops (`/app/admin/ops`) shows queued and running jobs, expired leases and failures in the last day under Workers. The Job queue tab lists every job with its attempts, worker, lease and last error, and links to the run. Each run's detail shows its worker job. Finished jobs are kept for 7 days.
- Logs go to stdout as JSON lines. On the compose stack, read them with `deploy/ops logs <env> [web|worker|scheduler]`; on a managed platform, use its log viewer. `/app/admin/logs` shows them only in a single-host setup with `LOG_SINK=file`.
- Use `/app/admin/jobs` for registry refresh scheduling (refreshes run in a worker and show in the Job queue) and [ingestion operations](../features/model-ingestion/ops.md) for staged catalog failures.
- The [benchmark runbook](../runbooks/08-benchmark-runs.md) covers cancel, resume, refunds and the stale-run sweep.
