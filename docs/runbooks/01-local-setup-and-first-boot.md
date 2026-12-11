# Runbook: Local setup and first boot

## What and when

An engineer brings up the control plane (Astro, port 4321), the execution plane (FastAPI, port 8001) and MongoDB on a laptop, or initializes a new environment's database. No app permission is needed; superadmin access comes from the seed.

## Code path

1. `scripts/initdb` loads the control plane's env file for the target from `apps/control-plane/` (`dev` → `.env`, `e2e` → `.env.e2e`, `staging` → `.env.staging`, `prod` → `.env.production`), then runs migrations and seeds. Both are idempotent and record what already ran.
2. `apps/control-plane/src/lib/db/run-migrations.ts` applies `apps/control-plane/src/lib/db/migrations/` (schema and indexes).
3. `apps/control-plane/src/lib/db/run-seeds.ts` applies `apps/control-plane/src/lib/db/seeds/` in order: roles and permissions (`001-rbac.ts`), the superadmin (`002-superadmin.ts`), system config, billing tiers, scenarios, provider presets and feature flags.
4. Start the processes (see Settings for which one).
5. Sign in as the superadmin, then do [platform setup](02-platform-setup.md). Until a provider connection exists, nothing that calls a model works.

## Data

| Collection | Written by | Notes |
| --- | --- | --- |
| `_migrations`, `_seeds` | initdb | Which steps already ran |
| `roles`, `permissions`, `rolePermissions` | `001-rbac.ts`, `016-rbac-sync.ts` | Re-synced on every seed run |
| `users` (Better Auth) | `002-superadmin.ts` | Uses `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` |
| `systemConfig` | `003-system-config.ts`, `020`, `025` | Global feature flags and settings |

## Settings

- Control plane (`apps/control-plane/.env`, loaded by the Astro config and `apps/control-plane/src/lib/load-env.ts`): `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `EXECUTION_PLANE_URL` (or `BENCHMARK_BACKEND_URL`), `INTERNAL_SERVICE_TOKEN`.
- Execution plane (`apps/execution-plane/.env`): `EXEC_INTERNAL_SERVICE_TOKEN` (must match the control plane's `INTERNAL_SERVICE_TOKEN`), `EXEC_INFERENCE_MODE` (`mock` or `live`), provider keys for live mode. See `apps/execution-plane/docs/runbook.md`.
- Which execution plane to run:

| Command | Execution plane | Use for |
| --- | --- | --- |
| `pnpm dev:full` | TypeScript mock | UI work, no model calls |
| `pnpm dev` + `pnpm bg:py` | Python, mock inference | Backend work without spend |
| `pnpm dev:full:real` | Python, live inference | Real model calls (costs money) |
| `pnpm dev:full:local-llm` | Python, local LLM server | Real calls without provider spend |

## Test it

- Unit: `pnpm test:run`, `pnpm test:contracts`, `pnpm test:bg:py`, `pnpm check:isolation`.
- E2E: copy `apps/control-plane/.env.e2e.example` to `apps/control-plane/.env.e2e` (git-ignored) and fill it in, then `pnpm initdb:e2e`, then `pnpm dev:e2e` (control plane loads `apps/control-plane/.env.e2e`), then `pnpm test:e2e smoke.spec.ts`.
- Manual: open `http://localhost:4321`, sign in as the superadmin, and check that `/app/admin/ops` shows the execution plane as healthy.

## Debug it

- `curl localhost:8001/healthz` (process) and `curl localhost:8001/readyz` (job storage).
- `mongosh "$DATABASE_URL" --eval 'db._seeds.find().sort({_id:-1}).limit(5)'` to see which seeds ran.
- Workflow logs: `/app/admin/logs` (needs file logging; see `apps/execution-plane/docs/runbook.md`).

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Every call to the execution plane gets a 401 | `INTERNAL_SERVICE_TOKEN` differs between the two processes | Set the same value in both |
| Port 8001 already in use | The mock and the Python service both started | Run only one execution plane |
| Can't sign in as superadmin | The seed ran without `SUPERADMIN_*` set | Set them and run `pnpm initdb` again |
| Drafting says "No model is available…" | No provider connection yet | Do [platform setup](02-platform-setup.md) |

## Undo

Drop the database and run `pnpm initdb` again. Never do this on staging or production; see `deploy/README.md`.
