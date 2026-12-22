# Runbook: Local setup and first boot

## What and when

An engineer brings up the web app (Astro, port 4321), the job worker and MongoDB on a laptop, or initializes a new environment's database. No app permission is needed; superadmin access comes from the seed. [Laptop setup](../../SETUP.md) has the step-by-step version; [set up an environment](14-set-up-an-environment.md) covers servers and managed platforms, and [create an environment's database](00-new-database.md) every place MongoDB can run. This page is what happens underneath.

## Code path

1. `pnpm initdb <env>` loads the settings `pnpm dev` uses: the root file (`dev` → `.env`, `test` → `.env.e2e`, `staging` → `.env.staging`, `production` → `.env.production`), or the env's settings folder when there is none. `deploy/ops db init <env>` (and `up`) loads the Docker stack's settings folder (`deploy/.local/<env>/` or `~/wisestack/<env>/config/`). So `pnpm dev` and the stack each get their own database and superadmin. It sets `ENVIRONMENT`, then runs migrations and seeds. Both are idempotent and record what already ran; for staging and production, `src/lib/db/database-target.ts` first checks the database is `wisestack_<env>`.
2. `src/lib/db/run-migrations.ts` applies `src/lib/db/migrations/` (schema and indexes).
3. `src/lib/db/run-seeds.ts` applies `src/lib/db/seeds/` in order: roles and permissions (`001-rbac.ts`), the superadmin (`002-superadmin.ts`), the Default organization with its General team, which the superadmin joins as team admin so the dashboard and projects work at first sign-in (`006-superadmin-default-org.ts`), system config, billing tiers, scenarios, provider presets and feature flags.
4. Start the web app and a worker (see Settings). One codebase runs both: `ROLE=web`, `ROLE=worker` or `ROLE=all` (`src/runtime/main.ts`).
5. Sign in as the superadmin, then do [platform setup](02-platform-setup.md). Until a provider connection exists, nothing that calls a model works.

## Data

| Collection | Written by | Notes |
| --- | --- | --- |
| `_migrations`, `_seeds` | initdb | Which steps already ran |
| `roles`, `permissions`, `rolePermissions` | `001-rbac.ts`, `016-rbac-sync.ts` | Re-synced on every seed run |
| `users` (Better Auth) | `002-superadmin.ts` | Uses `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` |
| `systemConfig` | `003-system-config.ts`, `020`, `025` | Global feature flags and settings |
| `organizations`, `teams`, `memberships` | `006-superadmin-default-org.ts`, `026` | Default org, its General team, superadmin as org admin and team admin; `026` adds the team to databases seeded before it |

## Settings

- `.env`, loaded by the Astro config and `src/lib/load-env.ts`, for both processes: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`.
- `INFERENCE_MODE`: `mock` (the default in development: sample answers, real scoring, no provider calls) or `live`. `LLM_OVERRIDE_URL` sends every model call to one local OpenAI-compatible server (Ollama, vLLM, LM Studio) and makes `live` the default.
- Which processes to run:

| Command | Runs | Use for |
| --- | --- | --- |
| `pnpm dev:full` (or `./run both`) | Web + worker + scheduler, mock inference | UI and backend work, no model calls |
| `pnpm dev:full:live` (or `./run both -live`) | Web + worker + scheduler, live inference | Real model calls (costs money, including the scheduled watch checks) |
| `pnpm dev:full` with `LLM_OVERRIDE_URL` set | Web + worker + scheduler, local model server | Real calls without provider spend |
| `pnpm dev` | Web only | Pages that start no job; queued jobs wait for a worker |
| `pnpm dev:scheduler` | Scheduler only | Timed work (see 10) when you started `pnpm dev` and `pnpm dev:worker` yourself |

## Test it

- Unit: `pnpm test:run`.
- E2E: copy `.env.e2e.example` to `.env.e2e` (git-ignored) and fill it in, then `pnpm initdb test`, then `pnpm dev:e2e` (web and worker load `.env.e2e`), then `pnpm test:e2e smoke.spec.ts`.
- Manual: open `http://localhost:4321`, sign in as the superadmin, run a Quick Compare, and check that `/app/admin/ops` shows no jobs waiting under Workers.

## Debug it

- `curl localhost:4321/api/readyz` (web process and database).
- `mongosh "$DATABASE_URL" --eval 'db._seeds.find().sort({_id:-1}).limit(5)'` to see which seeds ran.
- Logs: `/app/admin/logs`, or `pnpm trace <request-id>` for one request from start to finish. Files are in `./logs`.
- Jobs: `db.jobQueue.find({status: {$in: ["queued", "running"]}})`.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Runs stay "queued" | No worker is running | `pnpm dev:full`, or `pnpm dev:worker` next to `pnpm dev` |
| Watches say "Check is late" | No scheduler is running | `pnpm dev:full`, or `pnpm dev:scheduler` next to the others |
| Every answer is sample text | `INFERENCE_MODE` is `mock` | `pnpm dev:full:live`, or set `INFERENCE_MODE=live` |
| Can't sign in as superadmin | The seed ran without `SUPERADMIN_*` set, or into another database than the one you sign in to: `pnpm initdb` sets up `.env`'s, `deploy/ops db init` the stack's | Sign in with the login of the database the app uses (`.env` for `pnpm dev`, `deploy/.local/<env>/bootstrap.env` for a stack), or set it and rerun the matching command |
| Drafting says "No model is available…" | No provider connection yet | Do [platform setup](02-platform-setup.md) |

## Undo

Drop the database and run `pnpm initdb` again. Never do this on staging or production; see `deploy/README.md`.
