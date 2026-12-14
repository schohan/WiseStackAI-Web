# Runtime containers

See the [runtime diagram](arch-diagram.md#runtime) and [job lifecycle](05-eval-pipeline.md) for the connections between these processes. One image runs every process; `ROLE` picks what it does (`apps/control-plane/src/runtime/main.ts`).

| Container | Responsibility | Source |
| --- | --- | --- |
| Web (`ROLE=web`) | Serves prerendered pages and dynamic SSR/API routes, including session and tenant checks, workflow orchestration, and the admin UI. Queues background jobs, including registry refreshes. Live updates (Quick Compare events) re-read MongoDB, so any replica can serve any request; run as many as needed behind the gateway. | [Astro config](../../apps/control-plane/astro.config.mjs), [routes](../../apps/control-plane/src/pages/), [features](../../apps/control-plane/src/lib/features/) |
| Worker (`ROLE=worker`) | Claims jobs from the queue and runs them: Quick Compare, Quick Prompt, golden synthesis, benchmark runs and registry refreshes. Calls the model providers. Listens on no port; run as many as needed. | [Job worker](../../apps/control-plane/src/lib/modules/job-queue/), [job handlers](../../apps/control-plane/src/lib/modules/job-queue/job-handlers.ts), [benchmark runtime](../../apps/control-plane/src/lib/features/benchmarks/workflows/runtime/) |
| Scheduler | Runs `main.mjs maintenance` every `MAINTENANCE_INTERVAL_SECONDS` (300 by default): drift scans, webhook retries, due registry refreshes (queued for a worker as `registry_refresh` jobs), stale-job reconcile, file and audit retention, example auto-fill. A lease in `maintenanceLease` keeps passes from overlapping. | [maintenance](../../apps/control-plane/src/lib/modules/maintenance/maintenance.ts), [compose stack](../../deploy/compose.yaml) |
| Migrate (one-off) | Runs `main.mjs migrate` before each release: checks the database target, applies migrations and seeds. | [migrate](../../apps/control-plane/src/runtime/migrate.ts) |
| Gateway | Caddy: TLS, and round-robin over the web replicas. | [Caddyfile](../../deploy/Caddyfile) |
| Object storage | An S3-compatible bucket (AWS S3, R2, GCS; SeaweedFS in the local and LAN stacks) for uploads that web stores and workers read. | [S3 storage](../../apps/control-plane/src/lib/modules/file-storage/s3-file-storage.ts) |
| MongoDB | Stores application state (organization data, catalog, billing, workflow records) and the job queue (`jobQueue`, `benchmarkUnitCheckpoints`). | [Database config](../../apps/control-plane/src/lib/db-config.ts), [database setup](../../apps/control-plane/src/lib/db/) |

`ROLE=all` runs web and worker in one process, which is what CI and a small single-host setup use.
