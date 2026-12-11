# Runtime containers

See the [runtime diagram](arch-diagram.md#runtime) and [job lifecycle](05-eval-pipeline.md) for the connections between these processes. One image runs every process; `ROLE` picks what it does (`apps/control-plane/src/runtime/main.ts`).

| Container | Responsibility | Source |
| --- | --- | --- |
| Web (`ROLE=web`) | Serves prerendered pages and dynamic SSR/API routes, including session and tenant checks, workflow orchestration, and the admin UI. Queues background jobs. Registry refresh runs in process. | [Astro config](../../apps/control-plane/astro.config.mjs), [routes](../../apps/control-plane/src/pages/), [features](../../apps/control-plane/src/lib/features/) |
| Worker (`ROLE=worker`) | Claims jobs from the queue and runs them: Quick Compare, Quick Prompt, golden synthesis and benchmark runs. Calls the model providers. Listens on no port; run as many as needed. | [Job worker](../../apps/control-plane/src/lib/modules/job-queue/), [job handlers](../../apps/control-plane/src/lib/modules/job-queue/job-handlers.ts), [benchmark runtime](../../apps/control-plane/src/lib/features/benchmarks/workflows/runtime/) |
| Maintenance loop | Calls `POST /api/internal/maintenance` every 5 minutes: drift scans, webhook retries, registry refresh jobs, stale-job reconcile, retention. | [maintenance.mjs](../../deploy/vps/maintenance.mjs) |
| MongoDB | Stores application state (organization data, catalog, billing, workflow records) and the job queue (`jobQueue`, `benchmarkUnitCheckpoints`). | [Database config](../../apps/control-plane/src/lib/db-config.ts), [database setup](../../apps/control-plane/src/lib/db/) |

`ROLE=all` runs web and worker in one process, which is what CI and a small single-host setup use.
