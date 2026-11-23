# Application features

This reference describes the current checkout. Access to workflows depends on the active organization, permissions, feature flags, and billing entitlements.

## Model selection and validation

- **Dashboard and Workspaces** use `/app` and `/app/workspaces`. A workspace belongs to an application scenario and keeps the model shortlist, evaluations, decisions, and optional drift watch. Open the workspace for **All work**, **Evaluations**, and **Matches** where available. Older `/app/find/*` links redirect into Workspaces. See [workspace terminology](00-llm-context/workspace-glossary.md).
- **Model Registry and Compare** use `/app/registry` and `/app/compare`. Browse published inference models and compare catalog attributes and scores. See [model registry](features/model-registry/README.md).
- **Model Collections** at `/app/collections` group registry models for reuse. Collections support share links and export, and can supply models to an evaluation. See [model collections](features/model-collections/README.md).
- **Prompts** at `/app/prompts` store reusable prompt templates with private, team, or organization visibility. See [prompts](03-modules/prompts/module-context.md).
- **Datasets** at `/app/datasets` support uploads, sample datasets, and versioned records. Document-based generation creates a reviewable draft. The review and commit step saves a golden dataset. See [golden datasets](features/golden-datasets/README.md) and [golden synthesis](features/golden-synthesis/README.md).
- **Evaluations** under `/app/workspaces/:workspaceId/evaluations` compare shortlisted models against a dataset. An evaluation definition can have multiple runs with dedicated results pages. Accepting a winner updates the workspace decision. See [evaluations](features/evaluations/README.md).
- **Matches** under `/app/workspaces/:workspaceId/model-matcher` run prompt-based comparisons against scored models and can feed the evaluation shortlist. Live OpenRouter chat requires Execution Plane configuration. See [Model Matcher](features/model-matcher/README.md).
- **Drift** can monitor a workspace's saved model decision and surface alerts and re-evaluation where enabled. See [drift](features/drift/README.md).

## Organization and platform operations

- **Planning and Credit Spend** use `/app/planning` and `/app/spend` for workload and cost planning and credit usage. See [FinOps](features/finops/README.md) and [spend](features/spend/README.md).
- **Teams, Members, and Settings** cover tenant access and invitations, billing and credits, governance, integrations, and reports. See [teams](03-modules/team/module-context.md), [billing](features/billing/README.md), and [enterprise reports](03-modules/reports-enterprise/module-context.md).
- **Platform administration** under `/app/admin` includes tenants, flags, refresh schedules, job triage, audit and logs, platform models, and model sources. The admin registry contains staged models, inference models, scoring, and sources. See [Platform Ops](00-product/platform-ops.md) and [model ingestion](features/model-ingestion/README.md).
- **External agent access** includes MCP, A2A, and selected REST endpoints. See the [external access architecture](02-architecture/06-external-agent-access.md) for the exposed surface and discovery configuration.
