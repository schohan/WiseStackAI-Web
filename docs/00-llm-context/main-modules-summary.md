# Features and modules index

One row per feature or module: what it does, its doc, and its code. Code paths are under `src/`. Routes are under `pages/api/` (tenant routes in `pages/api/orgs/[orgId]/`, superadmin routes in `pages/api/admin/`).

## Product features (`lib/features/`)

| Feature | What it does | Doc | Code |
| --- | --- | --- | --- |
| Benchmarks | Score shortlisted models on a golden dataset, rank them, recommend Performance / Budget / Balanced, record the approved model per scenario | [benchmarks](../features/benchmarks.md) | `lib/features/benchmarks/` |
| Billing | Plans, credits, Stripe checkout and portal, plan limits | [billing](../features/billing.md) | `lib/features/billing/` |
| Drift | Watch an approved model or a comparison's choice; scheduled re-checks and alerts | [drift](../features/drift.md) | `lib/features/drift/` |
| FinOps | Workload profiles (estimated, from test runs, or from real usage), cost projections, cost guardrails (`/app/planning`) | [finops](../features/finops.md) | `lib/features/finops/` |
| Golden datasets | Versioned test cases per project: upload, samples, case files, task types, criteria, PII scan | [golden-datasets](../features/golden-datasets.md) | `lib/features/golden-datasets/` |
| Golden synthesis | Draft cases or criteria from text, documents, images or one example prompt; review and commit | [golden-synthesis](../features/golden-synthesis.md) | `lib/features/golden-synthesis/` |
| Model collections | Named, shareable lists of catalog models | [model-collections](../features/model-collections.md) | `lib/features/model-collections/` |
| Model ingestion | Catalog sources, provider connections, registry refresh jobs | [model-ingestion](../features/model-ingestion.md) | `lib/features/model-ingestion/` |
| Model registry | Staged and inference models, providers, the catalog | [model-registry](../features/model-registry.md) | `lib/features/model-registry/` |
| Model scoring | Weighted catalog score and superadmin boosts; top-N preview | [model-scoring](../features/model-scoring.md) | `lib/features/model-scoring/` |
| Quick Compare | One prompt against the top N scored models, as a worker job | [quick-compare](../features/quick-compare.md) | `lib/features/quick-compare/` |
| Spend | Credit spend by project, team and activity; provider cost records (`/app/spend`) | [spend](../features/spend.md) | `lib/features/spend/` |
| Marketing site | Public pages, pricing, blog, public API docs | [marketing-site](../features/marketing-site.md) | `marketing/` |
| Examples | Superadmin-curated example showcases | — | `lib/features/examples/` |

Feature doc template and list: [features/README.md](../features/README.md).

## Platform modules (`lib/modules/`)

| Module | What it does | Doc | Code |
| --- | --- | --- | --- |
| Admin | Superadmin tenants, Platform Ops, feature release, logs | [admin](../03-modules/admin.md) | `lib/modules/admin/` |
| Analysis | Catalog Compare across selected models | [analysis](../03-modules/analysis.md) | `lib/modules/analysis/` |
| API key | `wsk_` keys bound to one org with their own permissions | [api-key](../03-modules/api-key.md) | `lib/modules/api-key/`, `lib/middleware/api-key-access.ts` |
| Audit | Append-only audit log, org list and export, retention | [audit](../03-modules/audit.md) | `lib/modules/audit/` |
| Auth | Better Auth setup, passwords, account delete and restore | [auth](../03-modules/auth.md) | `lib/auth.ts`, `lib/modules/auth/`, `lib/middleware/auth.ts` |
| Compliance | Org compliance policies and project compliance filters | [compliance](../03-modules/compliance.md) | `lib/modules/compliance/` |
| Invite | Invites, invite email and resend, accept | [invite](../03-modules/invite.md) | `lib/modules/invites/` |
| Membership | User-to-org and user-to-team roles, seat limits | [membership](../03-modules/membership.md) | `lib/modules/membership/` |
| Notification | In-app and email notifications, preferences | [notification](../03-modules/notification.md) | `lib/modules/notification/` |
| Organization | Org lifecycle, plan, feature flags, suspension | [organization](../03-modules/organization.md) | `lib/modules/organization/` |
| Project | Projects, ownership, project limits | [project](../03-modules/project.md) | `lib/modules/projects/` |
| Prompts | Versioned prompts per project | [prompts](../03-modules/prompts.md) | `lib/modules/prompts/` |
| RBAC | Roles, permissions, permission checks | [rbac](../03-modules/rbac.md) | `lib/modules/rbac/`, `lib/middleware/rbac.ts` |
| Recommendation engine | Recommendation sets from benchmark results | [recommendation-engine](../03-modules/recommendation-engine.md) | `lib/modules/recommendation-engine/` |
| Report | Org reports and snapshots | [report](../03-modules/report.md) | `lib/modules/report/` |
| System config | Platform settings and per-org feature flags | [system-config](../03-modules/system-config.md) | `lib/modules/system-config/` |
| Team | Teams in an org, team limits | [team](../03-modules/team.md) | `lib/modules/teams/` |
| Webhook | Outbound webhooks, signed deliveries, retries | [webhook](../03-modules/webhook.md) | `lib/modules/webhook/` |
| Provider connections | Platform provider credentials, encrypted; resolved per call | [provider-connections](../03-modules/provider-connections.md) | `lib/features/model-ingestion/workflows/source-management/` |

## Runtime and shared code

| Area | What it does | Doc | Code |
| --- | --- | --- | --- |
| Job queue and worker | `jobQueue`, leases, retries, the five job handlers | [job lifecycle](../02-architecture/05-eval-pipeline.md) | `lib/modules/job-queue/`, `runtime/main.ts` |
| Maintenance | The scheduler's pass: drift scans, webhook retries, due platform jobs, retention | [containers](../02-architecture/02-containers.md) | `lib/modules/maintenance/`, `lib/modules/platform-jobs/` |
| Live updates | Server-sent events for Quick Compare | [job lifecycle](../02-architecture/05-eval-pipeline.md) | `lib/modules/live-updates/` |
| Quick Prompt | Try one model on one prompt, as a worker job | — | `lib/modules/quick-prompt/` |
| Model calls | Chat completion, live and mock callers, platform models | — | `lib/modules/inference/`, `lib/modules/model-run/`, `lib/modules/platform-models/` |
| Model access | Org allow and block lists for model creators and hosts | — | `lib/modules/model-access/` |
| Benchmark scenarios | Scenario catalog used to filter models and seed metrics | — | `lib/modules/benchmark-scenarios/` |
| File storage | S3-compatible or local storage for uploads | — | `lib/modules/file-storage/` |
| External agent access | MCP, A2A, capability catalog, discovery documents | [external agent access](../02-architecture/06-external-agent-access.md) | `lib/agent-access/`, `lib/mcp/`, `lib/a2a/` |
| Request checks | Session or key, tenant, permission | [coding standards](coding-standards.md#api-routes) | `lib/middleware/` |
| Database setup | Migrations and seeds | — | `lib/db/` |

Every permission and flag, and the roles holding each permission: [permission and flag inventory](../03-modules/rbac/permission-and-flag-inventory.md) (generated).
