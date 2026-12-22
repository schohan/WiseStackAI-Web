# WiseStackAI

WiseStackAI helps teams compare AI models for an application scenario, evaluate them against their own data, and track the resulting model decisions and costs.

Browse the Model Registry, create a Project, then start a prompt-based Quick Compare run or a dataset-backed Benchmark (each picks its own scenario). Review the results in the project and save the model decision. Planning estimates what the approved models would cost in production, from expected or real usage. Drift monitoring is available where enabled.

## Contents

- [Get started](#get-started)
- [Where code lives](#where-code-lives)
- [Environments and databases](#environments-and-databases)
- [Deploy](#deploy)
- [Run the platform: superadmin runbooks](docs/runbooks/README.md#run-the-platform)
- [Documentation](#documentation)
- [Documentation map](docs/README.md)

## Get started

Follow [laptop setup](SETUP.md). In short: install Node.js 24, pnpm, Docker and (for `pnpm dev`) MongoDB 7, run `pnpm install`, then either:

- `pnpm initdb dev` and `pnpm dev:full` for the web app on http://localhost:4321, a job worker and the scheduler, with hot reload; or
- `deploy/ops up dev` (or `test`, `staging`, `production`) to run that environment's whole stack in Docker, the way a server runs it.

WiseStackAI is one app built with Astro, Svelte 5, Tailwind, Better Auth and MongoDB. The web process serves the UI and API and owns tenant data, access, billing and run records. A worker process (`ROLE=worker`, or `ROLE=all`) from the same build runs the jobs (Quick Compare, Quick Prompt, drafting, benchmarks) from a MongoDB queue and calls the model providers.

## Where code lives

One app, one `package.json`, run from the repository root:

- [`src/pages/`](src/pages/): Astro pages and API routes.
- [`src/lib/features/`](src/lib/features/): product workflows; [`src/lib/modules/`](src/lib/modules/): platform modules, including the job queue and worker.
- [`src/components/`](src/components/): Svelte UI. [`src/runtime/main.ts`](src/runtime/main.ts): the process entry (`ROLE=web|worker|all`, `migrate`, `maintenance`).
- [`src/test/`](src/test/) and tests beside the code: unit and integration tests (Vitest). [`test/e2e/`](test/e2e/README.md): product journeys (Playwright).
- [`public/`](public/), [`config/`](config/): static files and provider-source presets. [`scripts/`](scripts/): database and DNS tools. [`deploy/`](deploy/README.md): image, stack and VPS playbook. [`Dockerfile`](Dockerfile): the one image.
- Packages: `dependencies` are what the running app loads (the only ones in the image); `devDependencies` are build and test tools.

To trace a benchmark, start with the [benchmark API route](src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/runs/index.ts). It calls the [benchmark workflow](src/lib/features/benchmarks/workflows/runs/benchmark.service.ts), which queues a job. A worker runs it with the [job handler](src/lib/features/benchmarks/workflows/runs/benchmark-job.ts) and the [benchmark runtime](src/lib/features/benchmarks/workflows/runtime/benchmark-runtime.ts).

## Environments and databases

| Environment | Database | Laptop (`deploy/ops up <env>`) | Server |
| --- | --- | --- | --- |
| `dev` (alias `local`) | `wisestack_dev` | http://localhost:8080; `pnpm dev` uses http://localhost:4321 | any host |
| `test` (alias `e2e`) | `wisestack_test` | http://test.localhost:8081 | any host |
| `staging` (alias `stage`) | `wisestack_staging` | http://staging.localhost:8082 | its own host |
| `production` (alias `prod`) | `wisestack_production` | http://production.localhost:8083 | its own host |

Each environment's settings live in `deploy/.local/<env>/` on a laptop and `~/wisestack/<env>/config/` on a server; `pnpm dev` reads the root `.env` (and `pnpm dev:e2e` reads `.env.e2e`). Templates with every setting are in `deploy/vps/env/`.

To create a database, on your machine outside Docker, on a server, on Atlas or inside a stack, follow [create an environment's database](docs/runbooks/00-new-database.md). It ends with one command:

```bash
deploy/ops db init <env>      # or, without Docker: pnpm initdb <env>
```

It runs the migrations, then seeds the superadmin, roles, system configuration and billing tiers. No providers or models are seeded: connect a provider and ingest its models from the admin registry. Rerunning it applies only what is new. For staging and production it refuses a database not named `wisestack_<env>`.

Edit [test-users.json](scripts/seed-data/test-users.json) to customize the optional fixture organizations and accounts. An organization's optional `plan` sets its billing plan (default `free`, which caps seats at 3); the first organization is on `starter` so the end-to-end invite tests have seats to invite into. Run `pnpm db:seed-test-users:dev` or `pnpm db:seed-test-users:test` to load them into the database in `.env` or `.env.e2e`. The fixture password is public and intended for disposable databases.

## Deploy

Neither staging nor production exists yet. The deployment playbooks bring up a new environment from nothing. Each environment runs one image as web and worker containers, behind HTTPS, plus MongoDB (Atlas for production).

- **[Start here](deploy/README.md#start-here)**: which script and guide to use for each deployment task. The same page covers the shape of an environment, hosting options (a VPS with Docker Compose now; any container host later; Cloudflare in front), and how the database is initialized.
- [Set up a server](docs/runbooks/21-set-up-a-server.md) takes a home or rented server to a running environment with one script and one settings file.
- [VPS playbook](deploy/vps/README.md) covers the same steps by hand: provisioning, configuration, the first release, later releases, backups, restore and rollback. Every step runs through [`deploy/ops`](deploy/ops); `deploy/ops up <env>` runs the same stack on your machine.
- [Existing LAN server](deploy/vps/README.md#existing-lan-server) covers staging on your own network, with a local MongoDB and LAN HTTPS.
- [Run without containers](deploy/README.md#run-without-containers) lists the settings and the manual Node steps.
- Before a production cutover, run the [staging acceptance checklist](docs/release/staging-acceptance.md), and keep the [runbooks](docs/runbooks/README.md) at hand.
- [Run the platform](docs/runbooks/README.md#run-the-platform) has step-by-step superadmin tasks: [set up an environment](docs/runbooks/14-set-up-an-environment.md), [read a running environment's settings](docs/runbooks/15-read-settings.md), [trace a user request](docs/runbooks/16-trace-a-request.md), [configure logs](docs/runbooks/17-logs.md), [switch between mock and live](docs/runbooks/18-mock-or-live.md), [back up and restore](docs/runbooks/19-backups-and-restore.md), [suspend or delete a tenant](docs/runbooks/12-org-suspension-and-deletion.md) and [invoice a customer](docs/runbooks/09-billing-and-credits.md#invoice-a-customer).

## Documentation

**Start here**

- [Laptop setup](SETUP.md), [create an environment's database](docs/runbooks/00-new-database.md) and [sign-in setup](docs/auth-setup.md) get a laptop running.
- [Application features](docs/application-features.md) maps workflows to current entry points and feature docs.
- [Documentation overview](docs/README.md) links architecture, feature dossiers, and module references, and says what to read first.
- [Documentation map](docs/README.md) lists the living docs by area; old designs and research are in `docs/archive/`.

**Architecture and code**

- [Code navigation](docs/02-architecture/code-navigation.md) maps routes, components, and domain code.
- [Runtime containers](docs/02-architecture/02-containers.md), [job lifecycle](docs/02-architecture/05-eval-pipeline.md), [benchmark scoring](docs/02-architecture/07-benchmark-scoring.md), and [datasets and criteria](docs/02-architecture/08-datasets-and-criteria.md).
- [Features](docs/features/README.md) and [platform modules](docs/03-modules/) have one doc each; each ends with what is not built.

**Product**

- [Product requirements](docs/00-product/product-requirements-document-v3.md), [user stories](docs/00-product/user-stories-by-module.md), [system use cases](docs/00-product/system-use-cases.md), and [Platform Ops](docs/00-product/platform-ops.md).

**Operations and release**

- [Runbooks](docs/runbooks/README.md): superadmin tasks for setting up and running an environment, and one page per product workflow.
- [Production readiness](docs/production-readiness.md) records release gates and verification results.
- [Local development and operations](docs/02-architecture/04-infrastructure.md) covers running the services and stuck-job triage.
- Deployment docs are listed under [Deploy](#deploy).

**Working on the repo**

- [AGENTS.md](AGENTS.md) sets the workflow rules for coding agents. [Current plan](docs/plans/todo.md) and [lessons learned](docs/plans/lessons.md) are kept in `docs/plans/`.
