# Permission and feature flag inventory

Generated from `rbac.schema.ts` and `system-config.schema.ts` by `pnpm docs:inventory`. Do not edit by hand.

## Permissions

| Permission | Description | superadmin | org_admin | org_member | team_admin | team_member | viewer |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `org.create` | Create a new organization | ✓ |  |  |  |  |  |
| `org.manage` | Manage organization settings | ✓ | ✓ |  |  |  |  |
| `org.delete` | Delete an organization | ✓ |  |  |  |  |  |
| `org.view` | View organization details | ✓ |  |  |  |  |  |
| `team.create` | Create a team within an organization | ✓ | ✓ | ✓ |  |  |  |
| `team.manage` | Manage team settings and members | ✓ | ✓ |  |  |  |  |
| `team.delete` | Delete a team | ✓ | ✓ |  |  |  |  |
| `team.view` | View team details and membership | ✓ | ✓ | ✓ |  |  |  |
| `member.invite` | Invite users to an organization or team | ✓ | ✓ |  | ✓ |  |  |
| `member.remove` | Remove members from an organization or team | ✓ | ✓ |  |  |  |  |
| `member.manage` | Manage member roles and permissions | ✓ | ✓ |  |  |  |  |
| `project.create` | Create a project within a team | ✓ |  | ✓ | ✓ | ✓ |  |
| `project.read` | View project details and contents | ✓ |  | ✓ |  | ✓ | ✓ |
| `project.update` | Update project settings | ✓ |  |  | ✓ | ✓ |  |
| `project.delete` | Delete a project | ✓ |  |  | ✓ |  |  |
| `preset.create` | Create scenario workspaces | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| `preset.read` | View scenario workspaces | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `preset.update` | Update scenario workspaces | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| `preset.delete` | Delete scenario workspaces | ✓ | ✓ |  |  |  |  |
| `collection.create` | Create model collections | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| `collection.read` | View model collections | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `collection.update` | Update model collections | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| `collection.delete` | Delete model collections | ✓ | ✓ |  | ✓ |  |  |
| `dataset.create` | Upload golden datasets | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| `dataset.read` | View golden datasets | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `dataset.update` | Update golden datasets | ✓ | ✓ |  | ✓ |  |  |
| `dataset.delete` | Delete golden datasets | ✓ | ✓ |  | ✓ |  |  |
| `benchmark.run` | Run model benchmarks, propose model decisions, and comment on them | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| `benchmark.read` | View benchmark results, decisions, and their comments | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `benchmark.export` | Export benchmark data and decision briefs | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| `benchmark.approve` | Approve, reject or request changes to proposed model decisions, and comment on them | ✓ | ✓ |  | ✓ |  |  |
| `quickCompare.run` | Run Quick Compare against top-ranked models | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| `quickCompare.read` | View Quick Compare previews and results | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `model.browse` | Browse the global model registry | ✓ |  | ✓ |  |  |  |
| `model.manage` | Manage the global model registry | ✓ |  |  |  |  |  |
| `compliance.configure` | Configure compliance policies | ✓ | ✓ |  |  |  |  |
| `compliance.view` | View compliance status and policies | ✓ | ✓ | ✓ |  |  | ✓ |
| `billing.manage` | Manage billing and subscriptions | ✓ | ✓ |  |  |  |  |
| `billing.view` | View billing and usage information | ✓ | ✓ |  |  |  | ✓ |
| `audit.read` | View audit logs | ✓ | ✓ | ✓ |  |  | ✓ |
| `audit.export` | Export audit log data | ✓ | ✓ |  |  |  |  |
| `system.configure` | Configure platform-wide system settings | ✓ |  |  |  |  |  |
| `drift.configure` | Configure drift monitoring rules | ✓ | ✓ |  |  |  |  |
| `drift.view` | View drift alerts and monitoring data | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `report.generate` | Generate reports | ✓ | ✓ | ✓ |  |  |  |
| `report.export` | Export reports | ✓ | ✓ | ✓ |  |  | ✓ |
| `apikey.create` | Create API keys | ✓ | ✓ |  |  |  |  |
| `apikey.revoke` | Revoke API keys | ✓ | ✓ |  |  |  |  |
| `webhook.view` | View webhook configuration and deliveries | ✓ | ✓ |  |  |  |  |
| `webhook.manage` | Manage and test webhooks | ✓ | ✓ |  |  |  |  |
| `prompt.read` | List and open prompts they are allowed to see | ✓ | ✓ |  | ✓ | ✓ | ✓ |
| `prompt.create` | Create prompts and duplicate shared prompts | ✓ | ✓ |  | ✓ | ✓ |  |
| `prompt.update` | Edit own prompts; org admins may edit any prompt | ✓ | ✓ |  | ✓ | ✓ |  |
| `prompt.delete` | Delete own prompts; org admins may delete any prompt | ✓ | ✓ |  | ✓ | ✓ |  |

Roles live in the database. `pnpm db:seed` syncs every role's permissions from `rbac.schema.ts` on each run, so a new permission needs no seed of its own.

## Feature flags

Release flags are canaries: off for every plan until a superadmin opens them to selected organisations or all. Plan flags follow the organisation's plan.

| Flag | Label | Kind | free | starter | growth | enterprise |
| --- | --- | --- | --- | --- | --- | --- |
| `enableQuickCompare` | Quick Compare | release | off | on | on | on |
| `enableCustomBenchmark` | Benchmarks | release | off | on | on | on |
| `enableDriftMonitoring` | Benchmark Drift Monitoring | release | off | on | on | on |
| `enableModelRegistry` | Model Registry | plan | on | on | on | on |
| `enablePresets` | Presets | plan | on | on | on | on |
| `enableGoldenDatasets` | Golden Datasets | plan | off | on | on | on |
| `enableThreeTierRecommendations` | Three-tier Recommendations | plan | on | on | on | on |
| `enableTcoDashboard` | Planning | plan | off | off | off | on |
| `enableCostGuardrails` | Cost Guardrails | plan | off | off | off | on |
| `enableCompliancePolicies` | Compliance Policies | plan | off | off | off | on |
| `enableComplianceDashboard` | Compliance Dashboard | plan | off | off | off | on |
| `enableAuditExport` | Audit Export | plan | off | off | off | on |
| `enableEnterpriseReports` | Enterprise Reports | plan | off | off | off | on |
| `enableWebhooks` | Webhooks | plan | off | off | off | on |
| `enableSsoSaml` | SSO / SAML | plan | off | off | off | on |
| `enableCustomRoles` | Custom Roles | plan | off | off | off | on |
| `enableApiAccess` | API Access | plan | off | on | on | on |
