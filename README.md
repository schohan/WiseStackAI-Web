# WiseStackAI

WiseStackAI helps teams compare AI models for an application scenario, evaluate them against their own data, and track the resulting model decisions and costs.

Browse the Model Registry, create a Project, then start a prompt-based Quick Compare run or a dataset-backed Benchmark (each picks its own scenario). Review the results in the project and save the model decision. Drift monitoring and cost planning are available where enabled.

## Contents

- [Get started](#get-started)
- [Where code lives](#where-code-lives)
- [Initialize a database](#initialize-a-database)
- [Deploy](#deploy)
- [Documentation](#documentation)
- [Documentation map](docs/README.md)

## Get started

1. Install Node.js (at least 20.19.0 for the MongoDB driver), pnpm, and a local MongoDB instance.
2. Follow [local setup](SETUP.md) to configure auth, then initialize your database as described below.
3. Run `pnpm dev:full` to start the web app on `http://localhost:4321` and a job worker. See [local development and operations](docs/02-architecture/04-infrastructure.md).

The Control Plane uses Astro, Svelte 5, Tailwind, Better Auth, and MongoDB. It serves the web UI and APIs and owns tenant data, access, billing, and run records. A worker process (`ROLE=worker`, or `ROLE=all`) from the same image runs the jobs (Quick Compare, Quick Prompt, drafting, benchmarks) from a MongoDB queue and calls the model providers.

## Where code lives

One app, one `package.json`, run from the repository root:

- [`src/pages/`](src/pages/): Astro pages and API routes.
- [`src/lib/features/`](src/lib/features/): product workflows; [`src/lib/modules/`](src/lib/modules/): platform modules, including the job queue and worker.
- [`src/components/`](src/components/): Svelte UI. [`src/runtime/main.ts`](src/runtime/main.ts): the process entry (`ROLE=web|worker|all`, `migrate`, `maintenance`).
- [`src/test/`](src/test/) and tests beside the code: unit and integration tests (Vitest). [`test/e2e/`](test/e2e/README.md): product journeys (Playwright).
- [`public/`](public/), [`config/`](config/): static files and provider-source presets. [`scripts/`](scripts/): database and DNS tools. [`deploy/`](deploy/README.md): image, stack and VPS playbook. [`Dockerfile`](Dockerfile): the one image.
- Packages: `dependencies` are what the running app loads (the only ones in the image); `devDependencies` are build and test tools.

To trace a benchmark, start with the [benchmark API route](src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/runs/index.ts). It calls the [benchmark workflow](src/lib/features/benchmarks/workflows/runs/benchmark.service.ts), which queues a job. A worker runs it with the [job handler](src/lib/features/benchmarks/workflows/runs/benchmark-job.ts) and the [benchmark runtime](src/lib/features/benchmarks/workflows/runtime/benchmark-runtime.ts).

## Initialize a database

1. Run `pnpm install` from the repository root and make sure MongoDB is reachable.
2. Configure the environment file for your target using the development example below. Use a database URL with the intended database name in its path, or set `DATABASE_NAME` separately if the URL has no database name. Set a unique bootstrap password for each environment and keep real credentials out of version control.
3. Run the matching command from the repository root.

The env files live at the repository root (`.env`, `.env.e2e`).

- Development uses `.env` with `pnpm initdb`.
- Staging uses `.env.staging` with `pnpm initdb:staging`.
- Production uses `.env.production` with `pnpm initdb:prod`.
- End-to-end tests use `.env.e2e` with `pnpm initdb:e2e`. It is git-ignored: copy `.env.e2e.example` to create it.

```bash
DATABASE_URL='mongodb://localhost:27017/wisestackai'
SUPERADMIN_EMAIL='admin@example.com'
SUPERADMIN_NAME='Platform Admin' # Optional
SUPERADMIN_PASSWORD='replace-with-a-unique-password'
```

The command runs migrations, then seeds the bootstrap superadmin, roles, and billing defaults. No providers or models are seeded: connect a provider and ingest its models from the admin registry. Each database records completed migrations and seeds, so you can rerun the command to apply pending steps. Changing seed files or bootstrap values does not update records from a completed seed.

- Edit [test-users.json](scripts/seed-data/test-users.json) to customize the optional fixture organizations and accounts. An organization's optional `plan` sets its billing plan (default `free`, which caps seats at 3); the first organization is on `starter` so the end-to-end invite tests have seats to invite into. After initialization, run `pnpm db:seed-test-users:dev` or `pnpm db:seed-test-users:test` to load them into development or the end-to-end database. The fixture password is public and intended for disposable databases.

## Deploy

Neither staging nor production exists yet. The deployment playbooks bring up a new environment from nothing. Each environment runs one image as two kinds of container, web and worker, behind HTTPS, plus MongoDB Atlas.

- [Deployment overview](deploy/README.md) covers the shape of an environment, hosting options (a VPS with Docker Compose now; any container host later; Cloudflare in front), and how the database is initialized.
- [VPS playbook](deploy/vps/README.md) walks through provisioning, configuration, the first release, later releases, backups, restore and rollback. Every step runs through [`deploy/ops`](deploy/ops); `deploy/ops up local` runs the same stack on your machine.
- [Existing LAN server](deploy/vps/README.md#existing-lan-server) covers staging on your own network, with a local MongoDB and LAN HTTPS.
- [Deployment reference](DeploymentGuide.md) lists every setting and the manual (non-container) steps.
- Before a production cutover, run the [staging acceptance checklist](docs/release/staging-acceptance.md), and keep the [runbooks](docs/runbooks/README.md) at hand.

## Documentation

**Start here**

- [Local setup](SETUP.md) and [auth setup](README-AUTH.md) get a development checkout running.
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

- [Production readiness](docs/production-readiness.md) records release gates and verification results.
- [Local development and operations](docs/02-architecture/04-infrastructure.md) covers running the services and stuck-job triage.
- Deployment docs are listed under [Deploy](#deploy).

**Working on the repo**

- [AGENTS.md](AGENTS.md) sets the workflow rules for coding agents. [Current plan](docs/plans/todo.md) and [lessons learned](docs/plans/lessons.md) are kept in `docs/plans/`.
