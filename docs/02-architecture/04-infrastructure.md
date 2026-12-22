# Local development and operations

## Run locally

[Laptop setup](../../SETUP.md) has the steps. In short:

1. `pnpm install`, then create the database with `pnpm initdb dev` (settings in the root `.env`; see [create an environment's database](../runbooks/00-new-database.md) and [sign-in setup](../auth-setup.md)).
2. Run `pnpm dev:full` for the web app (`http://localhost:4321`), a job worker and the scheduler, with mock inference. `pnpm dev:full:live` calls providers; set `LLM_OVERRIDE_URL` to send every call to a local OpenAI-compatible server instead. `pnpm dev` alone starts only the web app, and queued jobs wait until `pnpm dev:worker` runs.

Useful checks are `pnpm test:run`, `pnpm astro check` and `pnpm build`. See [scripts](../../package.json) and the [web CI workflow](../../.github/workflows/web.yml).

## Deployment boundaries

`pnpm build` produces one Node build; `dist/runtime/main.mjs` runs it as `ROLE=web`, `worker` or `all`. The [Dockerfile](../../Dockerfile) packages it as one image. Web and workers share one MongoDB database, which holds the job queue, and one S3-compatible bucket for uploads. Any number of web replicas can serve requests; sign-in rate limits, live updates and cancel go through MongoDB. A scheduled `main.mjs maintenance` pass (under a database lease) does the periodic work. Run any number of workers: they claim jobs with leases, and a job whose worker stops is taken over once its lease expires. Live inference needs provider connections (or `OPENROUTER_API_KEY`) and `PROVIDER_CREDENTIALS_KEY`.

To run the whole stack on your machine (gateway, two roles, scheduler, MongoDB, S3 storage), run `deploy/ops up <env>` (see [laptop setup](../../SETUP.md)). To stand up staging or production, follow the [deployment playbooks](../../deploy/README.md). See [production readiness](../production-readiness.md) for the release gates and cutover checks, and the [runbooks](../runbooks/README.md) for each workflow.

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
- Logs go to stdout as JSON lines. On the compose stack, read them with `deploy/ops logs <env> [web|worker|scheduler]`; on a managed platform, use its log viewer. While Grafana isn't connected, web, worker and scheduler also share one rotating log file (compose volume `logs`): `deploy/ops trace <env> <request-id>` prints one request from the API call through its jobs, and `/app/admin/logs` shows the lines ([runbook 16](../runbooks/16-trace-a-request.md)).
- Use `/app/admin/jobs` for registry refresh scheduling (refreshes run in a worker and show in the Job queue) and [model ingestion](../features/model-ingestion.md) for staged catalog failures.
- The [benchmark runbook](../runbooks/08-benchmark-runs.md) covers cancel, resume, refunds and the stale-run sweep.
