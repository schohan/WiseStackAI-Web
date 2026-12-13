# Control Plane

The Astro and Svelte app serves the WiseStackAI UI, product API, and internal job callbacks. It owns authentication, tenant data, billing, and user-facing run records.

Run commands from the [repository root](../../README.md). Follow [local setup](../../SETUP.md) for environment and database configuration.

| Command | Purpose |
| --- | --- |
| `pnpm dev:full` | Start the web app and a job worker (mock inference; `pnpm dev:full:live` calls providers) |
| `pnpm dev` | Start Astro on its own |
| `pnpm test:run` | Run the unit and integration tests |
| `pnpm build` | Build the standalone Node server in `apps/control-plane/dist/` |

- [`src/pages/`](src/pages/) contains Astro pages, public and tenant APIs, and internal callback routes.
- [`src/lib/features/`](src/lib/features/) contains product workflows. The [benchmarks feature](src/lib/features/benchmarks/) keeps its UI, workflow code, and tests together.
- [`src/lib/modules/`](src/lib/modules/) contains shared platform modules, including the job queue and worker (`job-queue/`).
- [`src/components/`](src/components/) contains shared UI and UI for features that have yet to move.

See [code navigation](../../docs/02-architecture/code-navigation.md) for the request flow and the [deployment guide](../../DeploymentGuide.md) for the Node server command.
