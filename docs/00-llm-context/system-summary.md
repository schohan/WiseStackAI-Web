# WiseStackAI — System Summary

Read this first before you write or change application code. Pair it with [coding-standards.md](coding-standards.md).

## Product

WiseStackAI helps a team pick, check and keep watching the LLM it uses for one application. The model market changes every month, published benchmarks rarely match a team's workload, and the cost of a poor fit is large. WiseStackAI keeps one record per application: the candidates, the evidence and the decision.

Core workflow: create a project → browse and compare the catalog → shortlist models (optionally run a Quick Compare on one prompt) → pick, upload or draft a golden dataset → run a benchmark → get Performance / Budget / Balanced recommendations → approve one model per scenario → optionally watch it for changes.

Three ways to compare models, each answering a different question:

- **Catalog Compare** (`/app/compare`): published registry scores side by side. No model calls.
- **Quick Compare** (project Comparisons tab, `/app/projects/:id/compare`): one prompt (plus optional context or image) sent to the top N scored models in a category. A `quick_compare` worker job.
- **Benchmarks** (`/app/projects/:id/benchmark`): a versioned golden dataset scored with deterministic and judge metrics. A `benchmark_run` worker job.

**Prompts** belong to one project (`/app/projects/:id/prompt`) and are reused by Try this model, Quick Compare and benchmarks (each run records the version it sent).

## Architecture

One TypeScript app (source in `src/`, at the repository root), built into one image. `ROLE` picks the process (`runtime/main.ts`):

- **web** (`ROLE=web`): Astro SSR pages and API routes. Owns auth, RBAC, tenant data and billing. Never calls a model inside a request; it charges credits, saves the record and queues a job.
- **worker** (`ROLE=worker`): claims jobs from the MongoDB `jobQueue` collection (`lib/modules/job-queue/`) with a lease and runs them. Serves no HTTP.
- **all**: both in one process (local development, CI).
- **scheduler**: runs `main.mjs maintenance` every few minutes (`lib/modules/maintenance/maintenance.ts`): drift scans, webhook retries, due platform jobs (registry refreshes are queued for a worker), stale-job reconcile, file and audit retention, example auto-fill. A lease in `maintenanceLease` stops passes from overlapping.

Job types (`lib/modules/job-queue/job-handlers.ts`): `quick_compare`, `quick_prompt`, `golden_synthesis`, `benchmark_run`, `registry_refresh`, `auto_top_off`. A job holds ids only. The worker resolves provider credentials per call (`lib/features/model-ingestion/workflows/source-management/resolve-credentials.ts`) from the platform provider connections, or `OPENROUTER_API_KEY` for OpenRouter models.

Live updates: only Quick Compare streams events to the page, over server-sent events (`pages/api/orgs/[orgId]/quick-compare/[matchId]/events.ts`). Other pages poll. Everything web replicas share (sessions, sign-in rate limits, live updates, cancel) is in MongoDB, so any replica can serve any request.

`INFERENCE_MODE=mock|live` decides whether jobs call providers. Mock is the default in development and tests; benchmarks still run the real scoring against a deterministic mock model.

Not in this system: a Python service, Redis or any cache layer, Fly.io, Slack or Jira integrations, PDF reports, SSO/SAML, user impersonation.

See the [runtime diagram](../02-architecture/arch-diagram.md#runtime), [containers](../02-architecture/02-containers.md) and [job lifecycle](../02-architecture/05-eval-pipeline.md).

## Hard rules

- **Multi-tenancy:** one shared database. Every query on a tenant-scoped collection includes `organizationId`.
- Every API route: authenticate → resolve the org → check the permission → scope queries to the org. See [coding-standards.md](coding-standards.md#api-routes).
- The web process queues long-running work; it never runs it in the request.
- Provider keys never go into a job payload, a log line or an audit row.

## Tech stack

| Component | Technology |
| --- | --- |
| Framework | Astro 5 (SSR, Node adapter) |
| UI | Svelte 5, runes only |
| Styling | Tailwind CSS 4 (`@tailwindcss/vite`, tokens in `src/styles/theme.css`) |
| Auth | Better Auth 1.x: email/password, plus Google, GitHub and X when their client ids are set |
| Database | MongoDB, native driver 7.x, no ODM |
| Tests | Vitest 4 (node environment, MongoMemoryServer for DB tests), Playwright for `test/e2e/` |
| Language | TypeScript 5, strict |
| Runtime | Node.js 24 (`.nvmrc` and `Dockerfile`, kept the same), pnpm |

Settings are read in `lib/config.ts` and `lib/db-config.ts`; `runtime/env-check.ts` lists what each role needs. Core ones: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `ROLE`, `INFERENCE_MODE`, `PROVIDER_CREDENTIALS_KEY`, `OPENROUTER_API_KEY`, `FILE_STORAGE_PROVIDER` (`s3` when deployed), `STRIPE_SECRET_KEY`. Old names are refused at startup (`lib/legacy-env.ts`).

## Where code lives

| Path (under `src/`) | What |
| --- | --- |
| `pages/app/` | Authenticated app pages (`AppLayout.astro`) |
| `pages/api/` | API routes. Tenant routes are under `pages/api/orgs/[orgId]/` |
| `pages/index.astro`, `pages/pricing.astro`, `pages/blog/`, `pages/docs/` | Public marketing site and API docs (`marketing/`) |
| `lib/features/<feature>/` | Product features, organized as `workflows/<workflow>/` (benchmarks also keeps its `ui/` there) |
| `lib/modules/<module>/` | Platform modules: org, teams, membership, RBAC, audit, job queue, webhooks, and others |
| `lib/middleware/` | `requireAuth`, `resolveTenantContext`, `requirePermission`, API-key checks |
| `components/` | Svelte components by area |
| `runtime/` | Process entry point and `migrate` |
| `lib/db/` | Migrations and seeds |

Index of every feature and module: [main-modules-summary.md](main-modules-summary.md).

## Data model

Collection names come from the `*_COLLECTION` constants in each `*.schema.ts`.

**Global:** Better Auth's `users`, `sessions`, `accounts`, `verifications` (plural, `usePlural: true`) and `rateLimits`; `roles`, `permissions`, `rolePermissions`; `systemConfig`; catalog: `providers`, `stagedModels`, `inferenceModels` (with stored `scoring`), `providerConnections`, `providerSourcePresets`, `benchmarkScenarios`; platform work: `stripeEvents` (webhook log), `jobQueue`, `platformJobs`, `registryRefreshJobs`, `registryRefreshOutcomes`, `maintenanceLease`, `exampleShowcases`; `_migrations`, `_seeds`.

**Tenant-scoped (carry `organizationId`):** `organizations`, `teams`, `memberships`, `invites`, `projects`, `promptTemplates`, `modelCollections`, `goldenDatasets`, `goldenDatasetVersions`, `goldenSynthesisJobs`, `datasetSourceDocuments`, `benchmarks`, `benchmarkResults`, `benchmarkTraces`, `benchmarkArtifacts`, `benchmarkUnitCheckpoints`, `decisionComments`, `quickCompares`, `quickPrompts`, `recommendationSets`, `billingAccounts`, `creditUsageRecords`, `creditLimits`, `creditRequests`, `billingCommerceEvents`, `providerCostRecords`, `workloadProfiles`, `costGuardrailPolicies`, `costGuardrailOverrides`, `compliancePolicies`, `driftConfigs`, `driftAlerts`, `driftPromptWatches`, `driftWatchSnapshots`, `reportSnapshots`, `auditLogs`, `apiKeys`, `webhooks`, `webhookDeliveries`, `notifications`, `notificationPreferences`, `a2aTasks`.

## Plans and feature flags

Plans are `free | starter | growth | enterprise` (`lib/modules/organization/organization.schema.ts`). The old ids `team` (→ `starter`), `platform` and `business` (→ `growth`) are normalized on read. Plans differ by limits and included credits, not by features: see `PLAN_TIER_CONFIG` in `organization.schema.ts` and `lib/features/billing/workflows/accounts/plan-config.ts`. Credits gate paid runs.

Every feature flag is on for every plan except `enableDriftMonitoring`, a release flag that is off by default and turned on per organization. Do not describe a feature as limited to a plan.

## RBAC

Users are global. A `memberships` row links a user to an org (and optionally a team) with a role.

| Role | Scope | Typical access |
| --- | --- | --- |
| `superadmin` | System | Everything, including the registry, scoring weights and Platform Ops |
| `org_admin` | Organization | Org settings, members, teams, billing, API keys, model access |
| `org_member` | Organization | Browse the catalog, create teams and projects, run benchmarks and Quick Compares |
| `team_admin` | Team | Team projects, datasets, collections, prompts and benchmarks; approve decisions; invite to the team |
| `team_member` | Team | Create and run benchmarks and Quick Compares in the team |
| `viewer` | Organization | Read only (dashboards, reports, audit) |

Roles and their permissions are seeded from `lib/modules/rbac/rbac.schema.ts`.

Permission keys are `area.action` (`project.create`, `benchmark.run`, `quickCompare.run`, `prompt.update`, …), defined in `lib/modules/rbac/rbac.schema.ts`. The generated [permission and flag inventory](../03-modules/rbac/permission-and-flag-inventory.md) lists every key and the roles that hold it.

## Personas

| Persona | Main job |
| --- | --- |
| Superadmin | Tenants, the global registry and refresh schedules, scoring, system config, Platform Ops (`/app/admin/ops`) |
| Org admin | Members, teams, billing, model access, governance settings |
| AI/ML engineer | Projects, catalog, collections, datasets, Quick Compare, benchmarks |
| Engineering leader | Reviews results, approves decisions, exports reports |
| Platform lead | Compliance policies, cost guardrails, drift watch |
| Finance user | Credit spend, cost planning |

Full detail: [personas](../00-product/personas.md).

## What to attach for a task

| Task | Attach |
| --- | --- |
| Any code change | This file and [coding-standards.md](coding-standards.md) |
| Feature or module work | Also its doc from [main-modules-summary.md](main-modules-summary.md) and the UC slice from [user-stories-by-module.md](../00-product/user-stories-by-module.md) |
| A workflow's operation or failure | Also its [runbook](../runbooks/README.md) |
| Benchmarks | Also [benchmark scoring](../02-architecture/07-benchmark-scoring.md) and [datasets and criteria](../02-architecture/08-datasets-and-criteria.md) |

More on working with an LLM in this repo: [working-with-llms.md](working-with-llms.md). Requirements: [PRD v3](../00-product/product-requirements-document-v3.md).
