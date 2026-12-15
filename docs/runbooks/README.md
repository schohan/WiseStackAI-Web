# Runbooks

One page per workflow, for engineers who operate and debug the app. Each page has the same sections: what and when, code path, data, settings, test it, debug it, failure modes and undo. Deeper design docs live elsewhere in `docs/`; runbooks link to them rather than repeat them.

| # | Workflow | Who starts it | Entry point |
| --- | --- | --- | --- |
| [00](00-new-database.md) | Create an environment's database (any env, with or without Docker) | Engineer, sysadmin | `deploy/ops db init <env>`, `pnpm initdb <env>` |
| [01](01-local-setup-and-first-boot.md) | Local setup and first boot | Engineer | `pnpm initdb`, `pnpm dev:full` |
| [02](02-platform-setup.md) | Providers, default models, feature flags | Superadmin | `/app/admin/providers`, `/app/admin/platform-models` |
| [03](03-org-onboarding.md) | Org onboarding | New user or superadmin | `/app/onboarding`, `/app/admin/tenants` |
| [04](04-user-invite-and-onboarding.md) | Invite a user | Org admin | `/app/members` → `/invites/<token>` |
| [05](05-roles-and-access.md) | Roles and access ("Forbidden") | Org admin | `/app/members` |
| [06](06-projects-and-quick-compare.md) | Projects and Quick Compare | Member | `/app/projects/<id>/shortlist/new` |
| [07](07-datasets-and-drafting.md) | Datasets and drafting | Member | Benchmark wizard → Dataset |
| [08](08-benchmark-runs.md) | Benchmark runs and stuck jobs | Member | `/app/projects/<id>/benchmark/new` |
| [09](09-billing-and-credits.md) | Billing and credits | Org admin, Stripe | `/app/settings/billing` |
| [10](10-reporting-and-maintenance.md) | Reports, spend, scheduled maintenance | Org admin, scheduler | `/app/settings/reports`, `main.mjs maintenance` |
| [11](11-user-offboarding.md) | Deactivate, remove or delete a user | Org admin or user | `/app/members` |
| [12](12-org-suspension-and-deletion.md) | Suspend an org (deletion is a gap) | Superadmin | `/app/admin/tenants` |
| [13](13-drift-watch.md) | Drift watch | Member, scheduler | Benchmark → Drift watch |

## Commands in these pages

The `curl` checks and `db.` queries in these pages are written for a local stack. On a deployed stack, run every operation through `deploy/ops` (see `deploy/README.md`), and run the `db.` queries in `deploy/ops shell <env> mongo`.

## Known gaps

Recorded where they bite, collected here:

- Orgs can't be deleted; suspend them instead ([12](12-org-suspension-and-deletion.md)).
- No UI or API sets per-org limit overrides ([09](09-billing-and-credits.md)).
- Only the user can restore a deleted account (no admin action), and a sole org admin can delete their account ([11](11-user-offboarding.md)).
- Cancelling a benchmark doesn't always refund ([08](08-benchmark-runs.md)).

## Keeping them true

- A change to a workflow updates its runbook in the same commit (see `AGENTS.md`).
- `pnpm test:run` includes `src/test/docs/doc-paths.test.ts`, which fails if any path a living doc cites in backticks no longer exists. It checks paths from the repository root (`src/`, `public/`, `docs/`, `deploy/`, `scripts/`, `test/`) and app source paths (`lib/`, `pages/`, `components/`, `runtime/`, `layouts/`, `marketing/`, read from `src/`). Git-ignored paths, such as local `.env` files, are skipped because they never exist in CI or a fresh checkout.
- New runbook: copy [_template.md](_template.md) and add a row above.

## Other docs

- Architecture and the stuck-job triage chart: `docs/02-architecture/04-infrastructure.md`
- Laptop setup: `SETUP.md`. Deployment: `deploy/README.md`
- Superadmin playbooks (set up, operate, support): `docs/playbooks/README.md`
- Per-feature operations notes: `docs/features/*/ops.md`
