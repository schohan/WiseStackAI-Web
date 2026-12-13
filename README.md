# WiseStackAI

WiseStackAI helps teams compare AI models for an application scenario, evaluate them against their own data, and track the resulting model decisions and costs.

Browse the Model Registry, create a Project, then start a prompt-based Quick Compare run or a dataset-backed Benchmark (each picks its own scenario). Review the results in the project and save the model decision. Drift monitoring and cost planning are available where enabled.

## Contents

- [Get started](#get-started)
- [Where code lives](#where-code-lives)
- [Initialize a database](#initialize-a-database)
- [Deploy](#deploy)
- [Documentation](#documentation)
- [All documentation files](docs/file-index.md)

## Get started

1. Install Node.js (at least 20.19.0 for the MongoDB driver), pnpm, and a local MongoDB instance.
2. Follow [local setup](SETUP.md) to configure auth, then initialize your database as described below.
3. Run `pnpm dev:full` to start the web app on `http://localhost:4321` and the local mock Execution Plane. For Python service setup, see [local development and operations](docs/02-architecture/04-infrastructure.md).

The Control Plane uses Astro, Svelte 5, Tailwind, Better Auth, and MongoDB. It serves the web UI and APIs and owns tenant data, access, billing, and run records. The separate Python Execution Plane executes jobs and maintains its own job store. Shared payload schemas live in [contracts](contracts/README.md).

## Where code lives

- [Control Plane](apps/control-plane/README.md) serves the UI, product API, and internal callbacks.
- [Execution Plane](apps/execution-plane/README.md) runs benchmarks, golden synthesis, and Quick Compare jobs.
- [Contracts](contracts/README.md) define the HTTP payloads shared by both apps and the [local mock](test/support/execution-plane/README.md). [Playwright](test/e2e/README.md) covers product journeys.

To trace a benchmark, start with the [benchmark API route](apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/runs/index.ts). It calls the [benchmark workflow](apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.service.ts), which submits through the [HTTP client](apps/control-plane/src/lib/modules/benchmark-backend-client/benchmark-backend.client.ts). The [FastAPI handler](apps/execution-plane/app/api/evals.py) schedules the [benchmark runtime](apps/execution-plane/app/jobs/benchmarks/benchmark_runtime.py). Astro reconciles the run through polling and [internal callbacks](apps/control-plane/src/pages/api/internal/benchmarks/).

## Initialize a database

1. Run `pnpm install` from the repository root and make sure MongoDB is reachable.
2. Configure the environment file for your target using the development example below. Use a database URL with the intended database name in its path, or set `DATABASE_NAME` separately if the URL has no database name. Set a unique bootstrap password for each environment and keep real credentials out of version control.
3. Run the matching command from the repository root.

The control plane's env files live in `apps/control-plane/`; the execution plane's live in `apps/execution-plane/`.

- Development uses `apps/control-plane/.env` with `pnpm initdb`.
- Staging uses `apps/control-plane/.env.staging` with `pnpm initdb:staging`.
- Production uses `apps/control-plane/.env.production` with `pnpm initdb:prod`.
- End-to-end tests use `apps/control-plane/.env.e2e` with `pnpm initdb:e2e`. It is git-ignored: copy `apps/control-plane/.env.e2e.example` to create it.

```bash
DATABASE_URL='mongodb://localhost:27017/wisestackai'
SUPERADMIN_EMAIL='admin@example.com'
SUPERADMIN_NAME='Platform Admin' # Optional
SUPERADMIN_PASSWORD='replace-with-a-unique-password'
```

The command runs migrations, then seeds the bootstrap superadmin, roles, and billing defaults. No providers or models are seeded: connect a provider and ingest its models from the admin registry. Each database records completed migrations and seeds, so you can rerun the command to apply pending steps. Changing seed files or bootstrap values does not update records from a completed seed.

- Edit [test-users.json](scripts/seed-data/test-users.json) to customize the optional fixture organizations and accounts. An organization's optional `plan` sets its billing plan (default `free`, which caps seats at 3); the first organization is on `starter` so the end-to-end invite tests have seats to invite into. After initialization, run `pnpm db:seed-test-users:dev` or `pnpm db:seed-test-users:test` to load them into development or the end-to-end database. The fixture password is public and intended for disposable databases.

## Deploy

Neither staging nor production exists yet. The deployment playbooks bring up a new environment from nothing. Each environment gets two containers, the control plane and the execution plane, behind HTTPS, plus MongoDB Atlas.

- [Deployment overview](deploy/README.md) covers the shape of an environment, hosting options (VPS now; Fly.io or a dedicated VM later; Cloudflare in front), and how the database is initialized.
- [VPS playbook](deploy/vps/README.md) walks through provisioning, configuration, the first release, later releases, backups, restore and rollback. It uses [`provision.sh`](deploy/vps/provision.sh), [`check-env.sh`](deploy/vps/check-env.sh) (preflight), [`release.sh`](deploy/vps/release.sh) and [`backup.sh`](deploy/vps/backup.sh).
- [Existing LAN server](deploy/vps/README.md#existing-lan-server) covers staging on your own network, with a local MongoDB and LAN HTTPS.
- [Fly.io playbook](deploy/fly/README.md) has app templates for both services. It has not been deployed yet.
- [Deployment reference](DeploymentGuide.md) lists every setting for both services and the manual (non-container) steps.
- Before a production cutover, run the [staging acceptance checklist](docs/release/staging-acceptance.md) and keep the [Execution Plane runbook](apps/execution-plane/docs/runbook.md) at hand.

## Documentation

**Start here**

- [Local setup](SETUP.md) and [auth setup](README-AUTH.md) get a development checkout running.
- [Application features](docs/application-features.md) maps workflows to current entry points and feature docs.
- [Documentation overview](docs/README.md) links architecture, feature dossiers, and module references, and says what to read first.
- [All documentation files](docs/file-index.md) lists every document by topic, including archives, research and plans.

**Architecture and code**

- [Code navigation](docs/02-architecture/code-navigation.md) maps routes, components, and domain code.
- [Runtime containers](docs/02-architecture/02-containers.md), [job lifecycle](docs/02-architecture/05-eval-pipeline.md), [benchmark scoring](docs/02-architecture/07-benchmark-scoring.md), and [datasets and criteria](docs/02-architecture/08-datasets-and-criteria.md).
- [Feature dossiers](docs/features/README.md) and [platform modules](docs/03-modules/) describe each capability. [Unimplemented modules](docs/03-modules/unimplemented-modules.md) lists the gaps.
- [Execution Plane docs](apps/execution-plane/docs/README.md) and [contracts](contracts/README.md).

**Product**

- [Product requirements](docs/00_-requirements/product-requirements-document.md), [user stories](docs/00-product/user-stories-by-module.md), [system use cases](docs/00-product/system-use-cases.md), and [Platform Ops](docs/00-product/platform-ops.md).

**Operations and release**

- [Production readiness](docs/production-readiness.md) records release gates and verification results.
- [Local development and operations](docs/02-architecture/04-infrastructure.md) covers running the services and stuck-job triage.
- Deployment docs are listed under [Deploy](#deploy).

**Working on the repo**

- [AGENTS.md](AGENTS.md) sets the workflow rules for coding agents. [Current plan](docs/plans/todo.md) and [lessons learned](docs/plans/lessons.md) are kept in `docs/plans/`.
