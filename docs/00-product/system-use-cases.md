# WiseStackAI — System use cases

The setup work every product feature depends on: bootstrap, schema, roles, registry, tenants, teams, invites, projects, settings, billing, API keys and audit. These are engineering prerequisites, not product features. Product stories and their status are in [user-stories-by-module.md](user-stories-by-module.md); requirements in [product-requirements-document-v3.md](product-requirements-document-v3.md). Setup steps for a real deployment: [runbooks/02-platform-setup.md](../runbooks/02-platform-setup.md).

---

## Dependency order

```
SYS-1 Bootstrap superadmin
  └─► SYS-2 Schema and indexes (migrations)
        └─► SYS-3 Roles and permissions
              └─► SYS-4 Model registry
                    └─► SYS-5 Provision organization
                          ├─► SYS-6 Create team
                          ├─► SYS-7 Invite and onboard user
                          └─► SYS-8 Create project
                                └─► product features

Cross-cutting: SYS-9 settings and flags · SYS-10 plans and billing · SYS-11 API keys · SYS-12 audit log
```

---

## SYS-1 — Bootstrap superadmin

On first boot a seed creates the superadmin from deployment config if none exists, and gives it the `superadmin` role with no org scope. It is idempotent; missing config stops the seed with a clear error. More superadmins are added by an existing one. Seeds: `lib/db/seeds/`.

## SYS-2 — Schema and indexes

Forward-only, idempotent migrations create collections and indexes and record which have run (`lib/db/migration-runner.ts`, `lib/db/migrations/`). Every tenant collection is indexed on `organizationId` first.

**Lifecycle rules**

- **Users** are soft-deleted only (`deletedAt`); sessions and org access are revoked. A deleted user who signs in again can restore the account (UC-1.11).
- **Memberships** can be deactivated and reactivated, or removed and restored. Every change is audited (UC-1.10).
- **Jobs** live in `jobQueue`; finished jobs are kept 7 days ([05-eval-pipeline.md](../02-architecture/05-eval-pipeline.md)).

## SYS-3 — Roles and permissions

A seed creates the permission set and six system roles: `superadmin`, `org_admin`, `org_member`, `team_admin`, `team_member`, `viewer`. System roles cannot be renamed or deleted; new permissions are added by later seeds without dropping existing mappings. Custom roles are not built. Definitions: `lib/modules/rbac/rbac.schema.ts`; the generated inventory of permissions and flags: [permission-and-flag-inventory.md](../03-modules/rbac/permission-and-flag-inventory.md). How personas map to roles: [personas.md](personas.md).

## SYS-4 — Model registry

Superadmins add provider sources; registry refresh jobs (queue job `registry_refresh`, scheduled hourly, daily or weekly) pull providers and models into the catalog, and superadmins review and publish staged models. All orgs browse the published registry. Detail: [`docs/features/model-ingestion.md`](../features/model-ingestion.md), [`docs/features/model-registry.md`](../features/model-registry.md).

## SYS-5 — Provision organization

A superadmin creates an org (name, plan, owner email), or a user creates one during onboarding. The system checks the slug is unique, creates the org with default settings and the plan's default flags, creates its billing account, creates a default team named "General", and either adds the owner as `org_admin` or sends an `org_admin` invite. A Free org receives one-time seed credits. A user may belong to several orgs. Detail: [`docs/03-modules/organization.md`](../03-modules/organization.md).

Org status is `active`, `suspended` or `deactivated`; suspended org users are blocked until a superadmin reactivates the org.

## SYS-6 — Create team

An org admin (or anyone with team create rights) creates a team with a name unique in the org; the creator becomes its `team_admin`. Members are added and removed directly. Detail: [`docs/03-modules/team.md`](../03-modules/team.md).

## SYS-7 — Invite and onboard user

An admin invites an email with a role (org or team scope). The system checks the person is not already a member and the org has a free seat, stores a secure token with an expiry, emails the link, and audits the invite. Invites can be re-sent and revoked. Accepting validates the token, creates the membership, and marks the invite used; a new user registers first with the email pre-filled. Detail: [`docs/03-modules/invite.md`](../03-modules/invite.md).

## SYS-8 — Create project

A member with project create rights creates a project for one use case, optionally under a team (none means org-level). Names are unique in the team or org, and the plan's project limit applies. The project owns its prompts, golden datasets, Quick Compares, benchmarks, approved models and decisions. It has no scenario of its own: each benchmark and Quick Compare picks one, and the project keeps one approved model per scenario. Detail: [`docs/03-modules/project.md`](../03-modules/project.md).

## SYS-9 — System settings and feature flags

Superadmins set platform defaults and turn feature flags on per organization. Every flag is on for every plan except the release flag `enableDriftMonitoring`, which is off by default. Flags are not plan gates. Defaults: `DEFAULT_FEATURE_FLAGS` in `lib/modules/organization/organization.schema.ts`; system config: [`docs/03-modules/system-config.md`](../03-modules/system-config.md).

Each deployment needs at least one worker process to run jobs from the queue ([05-eval-pipeline.md](../02-architecture/05-eval-pipeline.md)).

## SYS-10 — Plans and billing

Plan ids are `free | starter | growth | business | enterprise`. `business` is a legacy id read as `growth`, as are the old `team` (→ `starter`) and `platform` (→ `growth`). Customers see Free, Starter, Growth and Enterprise. Plans differ in project limit, seats, storage and included credits, not in features. Actions that cost credits are refused when the balance is short, and any user can buy credits or upgrade. Paid plans map to Stripe prices; Enterprise is contact-sales.

Limits and prices: `PLAN_TIER_CONFIG` and `PLAN_PROJECT_LIMITS` in `lib/features/billing/workflows/accounts/plan-config.ts`; seat and storage limits: `DEFAULT_BILLING_LIMITS` in `lib/modules/organization/organization.schema.ts`. Detail: [`docs/features/billing.md`](../features/billing.md).

## SYS-11 — API keys

An actor with key create rights makes a key with `system` or `organization` scope, a label, permissions no wider than their own, and an optional expiry. Only a hash and a short prefix are stored; the key is shown once. Keys can be revoked and expire automatically. Creation and revocation are audited. Detail: [`docs/03-modules/api-key.md`](../03-modules/api-key.md).

## SYS-12 — Audit log

Every state-changing action writes an append-only audit entry: actor (user, system or API key), action, resource, organization, before and after values, and request metadata. Retention depends on plan, with an override per org and a one-year floor for Enterprise (`DEFAULT_AUDIT_LOG_RETENTION_WEEKS` in `lib/modules/organization/organization.schema.ts`); the maintenance pass removes expired entries. Detail: [`docs/03-modules/audit.md`](../03-modules/audit.md).

---

## System use case → stories

| System use case | Needed by |
| --- | --- |
| SYS-1 | All superadmin stories (UC-0.x) |
| SYS-2, SYS-3 | Everything |
| SYS-4 | UC-1.2, UC-1.3, UC-1.4, UC-1.5 |
| SYS-5 | UC-1.1, UC-1.10, all org features |
| SYS-6 | UC-1.3, UC-1.6, UC-1.7 |
| SYS-7 | UC-1.1, UC-1.10 |
| SYS-8 | UC-1.3, UC-1.6, UC-1.7, UC-1.9 |
| SYS-9 | UC-0.3, release flags |
| SYS-10 | UC-0.4, UC-P.x, limit enforcement |
| SYS-11 | UC-3.8, CI and integrations |
| SYS-12 | UC-1.9, UC-3.3, UC-3.4 |

---

## Non-functional rules

| Rule | Meaning |
| --- | --- |
| Idempotency | Seeds and migrations are safe to re-run |
| Tenant isolation | Every tenant query includes `organizationId`; every org route checks membership |
| Audit coverage | Every state-changing action is logged |
| Backward-compatible migrations | Schema changes work during rolling deploys |
| Secrets | No credentials in code; provider secrets are encrypted and resolved per call in the worker, never queued |
| One store | MongoDB holds records, results and the job queue |
