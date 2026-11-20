# Runtime containers

See the [runtime diagram](arch-diagram.md#runtime) and [job lifecycle sequence](05-eval-pipeline.md#evaluations) for the connections between these processes.

| Container | Responsibility | Source |
| --- | --- | --- |
| Astro Node application | Serves prerendered pages and dynamic SSR/API routes, including session and tenant checks, workflow orchestration, and the admin UI. Registry refresh runs in process. | [Astro config](../../astro.config.mjs), [routes](../../src/pages/), [features](../../src/lib/features/) |
| MongoDB | Stores application state including organization data, catalog, billing, and customer-visible workflow records. | [Database config](../../src/lib/db-config.ts), [database setup](../../src/lib/db/) |
| FastAPI Execution Plane | Executes evaluations, synthesis, and Model Matcher jobs. Exposes service-authenticated job APIs and sends optional evaluation callbacks. | [Service source](../../src-api/services/execution-plane/app/), [contracts](../../contracts/README.md) |
| Execution Plane job database | Persists execution jobs, leases, checkpoints, and the evaluation callback outbox. SQLite is available locally. The production service example configures Postgres. | [Service env examples](../../src-api/services/execution-plane/), [runbook](../../src-api/services/execution-plane/docs/runbook.md) |
| TypeScript Execution Plane mock | Local and test substitute for the FastAPI process, selected via the same backend URL. | [Mock source](../../mocks/execution-plane/) |
