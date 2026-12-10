# Runbooks

One page per workflow, for engineers who operate and debug the app. Each page has the same sections: what and when, code path, data, settings, test it, debug it, failure modes and undo. Deeper design docs live elsewhere in `docs/`; runbooks link to them rather than repeat them.

| # | Workflow | Who starts it | Entry point |
| --- | --- | --- | --- |
| [01](01-local-setup-and-first-boot.md) | Local setup and first boot | Engineer | `pnpm initdb`, `pnpm dev:full` |
| [02](02-platform-setup.md) | Providers, default models, feature flags | Superadmin | `/app/admin/providers`, `/app/admin/platform-models` |
| [03](03-org-onboarding.md) | Org onboarding | New user or superadmin | `/app/onboarding`, `/app/admin/tenants` |
| [04](04-user-invite-and-onboarding.md) | Invite a user | Org admin | `/app/members` → `/invites/<token>` |
| [05](05-roles-and-access.md) | Roles and access ("Forbidden") | Org admin | `/app/members` |
| [06](06-projects-and-quick-compare.md) | Projects and Quick Compare | Member | `/app/projects/<id>/shortlist/new` |
| [07](07-datasets-and-drafting.md) | Datasets and drafting | Member | Benchmark wizard → Dataset |
| [08](08-benchmark-runs.md) | Benchmark runs and stuck jobs | Member | `/app/projects/<id>/benchmark/new` |
| [09](09-billing-and-credits.md) | Billing and credits | Org admin, Stripe | `/app/settings/billing` |
| [10](10-reporting-and-maintenance.md) | Reports, spend, scheduled maintenance | Org admin, cron | `/app/settings/reports`, `/api/internal/maintenance` |
| [11](11-user-offboarding.md) | Deactivate, remove or delete a user | Org admin or user | `/app/members` |
| [12](12-org-suspension-and-deletion.md) | Suspend or delete an org (gaps) | Superadmin | `/app/admin/tenants` |
| [13](13-drift-watch.md) | Drift watch | Member, cron | Benchmark → Drift watch |

## Known gaps

Recorded where they bite, collected here:

- Org suspension is not enforced, and orgs can't be deleted ([12](12-org-suspension-and-deletion.md)).
- The admin org routes exist twice, under `api/admin/orgs/` and `api/admin/organizations/` ([12](12-org-suspension-and-deletion.md)).
- No UI or API sets per-org limit overrides ([09](09-billing-and-credits.md)).
- Account deletion has no restore, and a sole org admin can delete their account ([11](11-user-offboarding.md)).
- Cancelling a benchmark doesn't always refund ([08](08-benchmark-runs.md)).

## Keeping them true

- A change to a workflow updates its runbook in the same commit (see `AGENTS.md`).
- `pnpm test:run` includes `apps/control-plane/src/test/docs/runbook-paths.test.ts`, which fails if any repository path a runbook cites in backticks (starting `apps/`, `docs/`, `deploy/`, `scripts/` or `test/`) no longer exists.
- New runbook: copy [_template.md](_template.md) and add a row above.

## Other docs

- Architecture and the stuck-job triage chart: `docs/02-architecture/04-infrastructure.md`
- Execution plane operations: `apps/execution-plane/docs/runbook.md`
- Deployment: `deploy/README.md`
- Per-feature operations notes: `docs/features/*/ops.md`
