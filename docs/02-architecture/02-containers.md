# Runtime containers

See the [runtime diagram](arch-diagram.md#runtime) and [job lifecycle sequence](05-eval-pipeline.md#evaluations) for the connections between these processes.

| Container | Responsibility | Source |
| --- | --- | --- |
| Astro Node application | Serves prerendered pages and dynamic SSR/API routes, including session and tenant checks, workflow orchestration, and the admin UI. Registry refresh runs in process. | [Astro config](../../apps/control-plane/astro.config.mjs), [routes](../../apps/control-plane/src/pages/), [features](../../apps/control-plane/src/lib/features/) |
| MongoDB | Stores application state including organization data, catalog, billing, and customer-visible workflow records. | [Database config](../../apps/control-plane/src/lib/db-config.ts), [database setup](../../apps/control-plane/src/lib/db/) |
| FastAPI Execution Plane | Executes evaluations, synthesis, and Model Matcher jobs. Exposes service-authenticated job APIs and sends optional evaluation callbacks. | [Service source](../../apps/execution-plane/app/), [contracts](../../contracts/README.md) |
| Execution Plane job database | Persists execution jobs, leases, checkpoints, and the evaluation callback outbox. Uses a dedicated MongoDB database in development and production. | [Service env examples](../../apps/execution-plane/), [runbook](../../apps/execution-plane/docs/runbook.md) |
| TypeScript Execution Plane mock | Local and test substitute for the FastAPI process, selected via the same backend URL. | [Mock source](../../test/support/execution-plane/) |
