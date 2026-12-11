# Local setup

1. Install Node.js (at least 20.19.0), pnpm, and MongoDB. Run `pnpm install` from the repository root.
2. Set `DATABASE_URL`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` in the local environment. See [auth setup](README-AUTH.md) and [database configuration](apps/control-plane/src/lib/db-config.ts).
3. Run `pnpm db:migrate` followed by `pnpm db:seed`. To bootstrap Platform Ops access, supply `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` when seeding. For a subsequent password reset, supply the same variables to `pnpm db:reset-password`.
4. Run `pnpm dev:full` for the web app plus a job worker, with mock inference. `pnpm dev:full:live` calls providers. See the [operations guide](docs/02-architecture/04-infrastructure.md).
5. Run `pnpm test:run` for the web test suite. See [Playwright configuration](playwright.config.ts) before running `pnpm test:e2e` against the isolated test environment.

`pnpm initdb:dev` loads `.env` and runs migrations and seeds. `pnpm initdb:e2e` uses `.env.e2e` for the separate test database.

The app reads its environment from `apps/control-plane/.env`. An older checkout may still have an untracked `apps/execution-plane/` folder (Python `.env`, virtualenv, job database): nothing reads it, so delete it once you have copied anything you need.
