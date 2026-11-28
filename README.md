# WiseStackAI

WiseStackAI helps teams compare AI models for an application scenario, evaluate them against their own data, and track the resulting model decisions and costs.

Browse the Model Registry, create a Workspace for a scenario, then start a prompt-based Model Matcher run or a dataset-backed Evaluation. Review the results in the workspace and save the model decision. Drift monitoring and cost planning are available where enabled.

## Contents

- [Get started](#get-started)
- [Where code lives](#where-code-lives)
- [Initialize a database](#initialize-a-database)
- [Documentation](#documentation)
- [All documentation files](docs/file-index.md)

## Get started

1. Install Node.js (at least 20.19.0 for the MongoDB driver), pnpm, and a local MongoDB instance.
2. Follow [local setup](SETUP.md) to configure auth, then initialize your database as described below.
3. Run `pnpm dev:full` to start the web app on `http://localhost:4321` and the local mock Execution Plane. For Python service setup, see [local development and operations](docs/02-architecture/04-infrastructure.md).

The Control Plane uses Astro, Svelte 5, Tailwind, Better Auth, and MongoDB. It serves the web UI and APIs and owns tenant data, access, billing, and run records. The separate Python Execution Plane executes jobs and maintains its own job store. Shared payload schemas live in [contracts](contracts/README.md).

## Where code lives

- [Control Plane](apps/control-plane/README.md) serves the UI, product API, and internal callbacks.
- [Execution Plane](apps/execution-plane/README.md) runs evaluations, golden synthesis, and Model Matcher jobs.
- [Contracts](contracts/README.md) define the HTTP payloads shared by both apps and the [local mock](test/support/execution-plane/README.md). [Playwright](test/e2e/README.md) covers product journeys.

To trace an evaluation, start with the [evaluation API route](apps/control-plane/src/pages/api/orgs/[orgId]/evaluations/[evaluationId]/runs/index.ts). It calls the [evaluation workflow](apps/control-plane/src/lib/features/evaluations/workflows/runs/evaluation.service.ts), which submits through the [HTTP client](apps/control-plane/src/lib/modules/evaluation-backend-client/evaluation-backend.client.ts). The [FastAPI handler](apps/execution-plane/app/api/evals.py) schedules the [evaluation runtime](apps/execution-plane/app/jobs/evaluations/evaluation_runtime.py). Astro reconciles the run through polling and [internal callbacks](apps/control-plane/src/pages/api/internal/evaluations/).

## Initialize a database

1. Run `pnpm install` from the repository root and make sure MongoDB is reachable.
2. Configure the environment file for your target using the development example below. Use a database URL with the intended database name in its path, or set `DATABASE_NAME` separately if the URL has no database name. Set a unique bootstrap password for each environment and keep real credentials out of version control.
3. Run the matching command from the repository root.

- Development uses `.env` with `pnpm initdb`.
- Staging uses `.env.staging` with `pnpm initdb:staging`.
- Production uses `.env.production` with `pnpm initdb:prod`.
- End-to-end tests use `.env.e2e` with `pnpm initdb:e2e`.

```bash
DATABASE_URL='mongodb://localhost:27017/wisestackai'
SUPERADMIN_EMAIL='admin@example.com'
SUPERADMIN_NAME='Platform Admin' # Optional
SUPERADMIN_PASSWORD='replace-with-a-unique-password'
```

The command runs migrations, then seeds the bootstrap superadmin, roles, billing defaults, and model registry. Each database records completed migrations and seeds, so you can rerun the command to apply pending steps. Changing seed files or bootstrap values does not update records from a completed seed.

- Edit [providers.json](scripts/seed-data/providers.json) before initializing a fresh database to customize the provider catalog. Keep provider slugs used by the bundled starter models if you want those models seeded.
- Edit [test-users.json](scripts/seed-data/test-users.json) to customize the optional fixture organizations and accounts. After initialization, run `pnpm db:seed-test-users:dev` or `pnpm db:seed-test-users:test` to load them into development or the end-to-end database. The fixture password is public and intended for disposable databases.

## Documentation

- [Application features](docs/application-features.md) maps workflows to current entry points and feature docs.
- [Documentation overview](docs/README.md) links architecture, feature dossiers, and module references.
- [All documentation files](docs/file-index.md) lists individual documents by topic.
- [Production readiness](docs/production-readiness.md) records recommended release work and verification results.
- [Code navigation](docs/02-architecture/code-navigation.md) maps routes, components, and domain code.
