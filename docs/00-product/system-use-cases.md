# WiseStackAI — System Use Cases

System-level use cases that must be implemented before any application feature can function. These cover infrastructure bootstrapping, schema provisioning, tenant lifecycle, authentication, authorization, and the foundational data structures that every tier depends on.

**Tier:** These use cases are part of **Tier 0** (Platform Foundation). See [user-stories-by-module.md](user-stories-by-module.md) for application UCs and tier overview.

**Source documents:** [problem.md](problem.md), [personas.md](personas.md), [user-stories-by-module.md](user-stories-by-module.md), [multi-tenant-arch.md](../archive/architecture/multi-tenant-arch.md). Product summary: [../00_-requirements/product-requirements-document.md](../00_-requirements/product-requirements-document.md).

---

## Scope

This document covers the "below the waterline" work — the system operations, data models, and bootstrapping flows that are invisible to end users but required before any customer-facing feature (Tier 1–3) can operate. These are not product features; they are engineering prerequisites.

---

## Dependency Map

```
SYS-1: Bootstrap Superadmin
  └─► SYS-2: Initialize Database Schema
        └─► SYS-3: Seed RBAC Roles & Permissions
              └─► SYS-4: Seed Global Model Registry
                    └─► SYS-5: Provision Organization (Tenant)
                          ├─► SYS-6: Create Team
                          ├─► SYS-7: Invite & Onboard User
                          └─► SYS-8: Create Project
                                └─► Application features (Tier 1+)
```

Cross-cutting (no strict ordering, but required before production):

```
SYS-9:  Configure System Settings & Feature Flags
SYS-10: Set Up Billing & Subscription Tiers
SYS-11: Provision API Keys
SYS-12: Initialize Audit Log Infrastructure
```

---

## SYS-1: Bootstrap Superadmin Account

| Field | Description |
| --- | --- |
| **Actor** | System (automated) or DevOps engineer |
| **Goal** | Create the initial Superadmin user so the platform can be administered |
| **Preconditions** | Application is deployed. Database is reachable. No users exist. |
| **Main flow** | 1. On first deployment (or via a CLI seed command), the system checks whether a Superadmin user exists. 2. If none exists, creates a Superadmin user with credentials from environment variables or a secure vault. 3. Creates a global membership record with the `superadmin` role. 4. Logs the bootstrap event to the system audit log. |
| **Postconditions** | Exactly one Superadmin user exists. The Superadmin can log in and begin platform setup. |
| **Alternatives** | Superadmin already exists → skip (idempotent). Environment variables missing → abort with clear error. Multiple Superadmins needed → additional accounts created via the first Superadmin. |
| **Data created** | `users` document, `memberships` document (role: `superadmin`, no org scope). |

---

## SYS-2: Initialize Database Schema & Indexes

| Field | Description |
| --- | --- |
| **Actor** | System (automated migration on deploy) |
| **Goal** | Create all MongoDB collections, indexes, and constraints so the application has a consistent data layer |
| **Preconditions** | MongoDB instance is running and accessible. |
| **Main flow** | 1. Migration runner executes on application startup (or via CLI). 2. Creates collections if they do not exist: `users`, `organizations`, `teams`, `memberships`, `invites`, `permissions`, `roles`, `rolePermissions`, `projects`, `auditLogs`, `systemConfig`, `apiKeys`, `stagedModels`, `providers`, `presets`, `goldenDatasets`, `goldenDatasetVersions`, `goldenSynthesisJobs`, `datasetSourceDocuments`, `evaluations`, `evaluationResults`, `driftAlerts`, `compliancePolicies`, `billingAccounts`, `registryRefreshJobs`. 3. Creates unique indexes: `users.email`, `organizations.slug`, `invites.token`, `permissions.key`, `roles.name`, `apiKeys.hashedKey`. 4. Creates compound indexes for query performance: `memberships(userId, organizationId, teamId)`, `projects(organizationId, teamId)`, `auditLogs(organizationId, timestamp)`, `evaluations(organizationId, teamId, createdAt)`. 5. Creates TTL indexes: `invites.expiresAt` (auto-delete expired invites). 6. Records migration version to prevent re-execution. |
| **Postconditions** | All collections and indexes exist. Schema is versioned. Application can read and write to all collections. |
| **Alternatives** | Migration already applied → skip (idempotent via version tracking). Index creation fails on existing data → log error, alert Superadmin, continue with remaining indexes. |
| **Key constraint** | Migrations must be forward-only and idempotent. No destructive migrations without explicit Superadmin approval. |

### Core Collections Reference

| Collection | Scope | Tenant-Isolated | Purpose |
| --- | --- | :---: | --- |
| `users` | Global | No | User accounts (not tenant-bound). **Soft delete only:** set `deletedAt`; no hard delete. |
| `organizations` | Global | No | Tenant records |
| `teams` | Per-org | Yes | Teams within organizations |
| `memberships` | Per-org | Yes | User-to-org/team role assignments. Supports **deactivated** (reversible) and **soft-deleted** (restorable); use `status` and/or `deletedAt` as needed. |
| `invites` | Per-org | Yes | Pending user invitations |
| `permissions` | Global | No | Granular permission definitions |
| `roles` | Global + Per-org | Partial | System roles (global) + custom roles (per-org) |
| `rolePermissions` | Global + Per-org | Partial | Role-to-permission mappings |
| `projects` | Per-org/team | Yes | Workspaces for evaluations and presets |
| `auditLogs` | Per-org | Yes | Immutable event log |
| `systemConfig` | Global | No | Feature flags, rate limits, defaults |
| `apiKeys` | Global + Per-org | Partial | System and org-level API keys |
| `stagedModels` | Global | No | Staging area for models loaded from external sources |
| `providers` | Global | No | AI provider metadata |
| `presets` | Per-org/team | Yes | User-defined requirement profiles |
| `goldenDatasets` | Per-org/team | Yes | Uploaded or synthesized evaluation datasets |
| `goldenDatasetVersions` | Per-org/team | Yes | Immutable dataset versions with embedded samples |
| `goldenSynthesisJobs` | Per-org/team | Yes | Golden synthesis job records (draft goldens, credits, status) |
| `datasetSourceDocuments` | Per-org/team | Yes | Uploaded files used as synthesis source documents |
| `evaluations` | Per-org/team | Yes | Evaluation run records |
| `evaluationResults` | Per-org/team | Yes | Per-sample evaluation scores |
| `traces`, `traceEvents` | Per-org/team | Yes | **(Planned)** Trace metadata for eval runs (Control Plane persistence from Execution Plane callbacks) |
| `metrics_runs`, `metrics_rollups` | Per-org/team | Yes | **(Planned)** Aggregated eval metrics for trends / dashboards |
| `driftAlerts` | Per-org | Yes | Drift detection events |
| `compliancePolicies` | Per-org | Yes | Org-wide compliance rules |
| `billingAccounts` | Per-org | Yes | Subscription and usage tracking |
| `registryRefreshJobs` | Global | No | Superadmin registry ingest jobs (OpenRouter / Artificial Analysis) |

### User and membership lifecycle (soft delete, deactivate, restore)

- **User accounts:** Deletion is **soft delete only**. Set `deletedAt` on the `users` document; revoke sessions and org access. Do not hard-delete user or audit records. A deleted user who logs in again can **restore** their account (clear `deletedAt`) via the dashboard without signing up again. See UC-1.11 (Delete own account).
- **Organization members:** Org Admin can **deactivate** (temporary loss of access, reversible), **reactivate**, **soft-delete** (mark membership as deleted, e.g. `deletedAt` on membership or equivalent), and **restore** (revert soft-delete). All actions are audited. See UC-1.10 (Manage organization users and roles).

---

## SYS-3: Seed RBAC Roles & Permissions

| Field | Description |
| --- | --- |
| **Actor** | System (automated seed on deploy) |
| **Goal** | Populate the default roles and permissions so authorization works from the first login |
| **Preconditions** | Database schema is initialized (SYS-2). |
| **Main flow** | 1. Seed runner checks whether system roles already exist. 2. Creates global permissions: `org.create`, `org.manage`, `org.delete`, `org.view`, `team.create`, `team.manage`, `team.delete`, `team.view`, `member.invite`, `member.remove`, `member.manage`, `project.create`, `project.read`, `project.update`, `project.delete`, `preset.create`, `preset.read`, `preset.update`, `preset.delete`, `dataset.create`, `dataset.read`, `dataset.update`, `dataset.delete`, `evaluation.run`, `evaluation.read`, `evaluation.export`, `model.browse`, `model.manage`, `compliance.configure`, `compliance.view`, `billing.manage`, `billing.view`, `audit.read`, `audit.export`, `system.configure`, `drift.configure`, `drift.view`, `report.generate`, `report.export`, `apikey.create`, `apikey.revoke`. 3. Creates system roles and assigns permissions: |

### System Roles

| Role | Scope | Key Permissions |
| --- | --- | --- |
| `superadmin` | System-wide | All permissions (system.configure, org.create, org.manage, model.manage, billing.manage — full access) |
| `org_admin` | Organization | org.manage, team.create, team.manage, team.delete, member.invite, member.remove, member.manage, billing.manage, audit.read, apikey.create, apikey.revoke |
| `org_member` | Organization | team.view, project.create, project.read, preset.read, model.browse, audit.read (own team) |
| `team_admin` | Team | project.create, project.update, project.delete, member.invite, preset.create, preset.update, dataset.create, dataset.update, evaluation.run |
| `team_member` | Team | project.create, project.read, project.update, preset.create, preset.read, dataset.create, dataset.read, evaluation.run, evaluation.read |
| `viewer` | Organization | project.read, preset.read, dataset.read, evaluation.read, compliance.view, billing.view, audit.read, report.export |

| Field (continued) | Description |
| --- | --- |
| **Postconditions** | All system roles and permissions exist. Memberships can reference valid roles. |
| **Alternatives** | Roles already seeded → skip (idempotent via name uniqueness). New permissions added in a later migration → additive only, existing role-permission mappings preserved. |
| **Key constraint** | System roles (`isSystem: true`) cannot be deleted or renamed by Org Admins. Org Admins may create custom roles for their organization that compose from the global permission set. |

---

## SYS-4: Seed Global Model Registry

| Field | Description |
| --- | --- |
| **Actor** | System (automated) + Superadmin (ongoing curation) |
| **Goal** | Populate the model registry with initial provider and model data so evaluations and recommendations can function |
| **Preconditions** | Database schema is initialized (SYS-2). |
| **Main flow** | 1. Seed script loads initial provider data: provider name, API base URL, authentication method, supported regions, data processing locations, terms of service URL, compliance certifications. 2. For each provider, loads model data: model identifier, display name, capabilities (chat, code, embedding, vision, etc.), context window size, pricing (input/output per 1K tokens), benchmark scores (MMLU, HumanEval, etc.), deployment options (API, on-prem, cloud marketplace), compliance metadata (HIPAA, GDPR, SOC2, data residency), status (active, deprecated, preview). 3. Creates or updates `providers` and `stagedModels` documents. 4. Superadmin reviews and publishes the registry. |
| **Postconditions** | Registry contains at least the initial set of major providers (OpenAI, Anthropic, Google, Meta, Mistral, Cohere, AWS Bedrock, Azure OpenAI) and their models. All organizations can browse the registry. |
| **Alternatives** | Model data is incomplete → marked with `dataQuality: "partial"` flag. Automated pricing scrape disagrees with seed data → flagged for Superadmin review. |
| **Data created** | `providers` documents, `stagedModels` documents. |

### Provider Document Structure

```
{
  _id, name, slug, apiBaseUrl, authMethod,
  regions: [], dataProcessingLocations: [],
  complianceCertifications: [],
  termsUrl, status, createdAt, updatedAt
}
```

### Model Document Structure

```
{
  _id, providerId, identifier, displayName,
  capabilities: [], contextWindow,
  pricing: { input1kTokens, output1kTokens },
  benchmarks: { mmlu, humanEval, ... },
  deploymentOptions: [],
  compliance: { hipaa, gdpr, soc2, dataResidency: [] },
  status, dataQuality, releasedAt, deprecatedAt,
  createdAt, updatedAt
}
```

---

## SYS-5: Provision Organization (Tenant)

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Create a new customer organization with isolated data, default configuration, and an initial Org Admin so the customer can begin using the platform |
| **Preconditions** | Superadmin is authenticated. Customer has been approved for onboarding (sales process or self-service signup). RBAC roles are seeded (SYS-3). |
| **Main flow** | 1. Superadmin (or self-service signup flow) provides: organization name, slug (URL-safe identifier), billing tier (free, team, platform, enterprise), Org Admin email, and optional settings (industry, size, region). 2. System validates slug uniqueness. 3. Creates `organizations` document with default configuration: default preset preferences, compliance requirements (none initially), budget thresholds (none initially), feature flags (tier-appropriate defaults). 4. Creates a `billingAccounts` document linked to the organization with tier limits (max seats, max evaluations/month, max dataset storage). 5. If the Org Admin email matches an existing user → creates a `memberships` document with role `org_admin`. 6. If the Org Admin email is new → creates an `invites` document with role `org_admin` and sends an invitation email with a secure token. 7. Creates a default "General" team within the organization. 8. Logs the provisioning event to `auditLogs`. |
| **Postconditions** | Organization exists with a unique slug. Billing account is configured. Org Admin can log in (or has received an invite). Default team exists. Organization is ready for team and user setup. |
| **Alternatives** | Slug already taken → return validation error. Org Admin email already belongs to another org → user gains multi-org membership (supported by architecture). Self-service signup → Superadmin step is replaced by automated provisioning with free tier defaults. |

### Organization Document Structure

```
{
  _id, name, slug, ownerId,
  plan: "free" | "team" | "platform" | "enterprise",
  settings: {
    industry, size, region, timezone,
    defaultPresetConfig: {},
    complianceRequirements: [],
    budgetThresholds: {}
  },
  featureFlags: {},
  status: "active" | "suspended" | "deactivated",
  createdAt, updatedAt
}
```

### Billing Account Document Structure

```
{
  _id, organizationId,
  plan, tier,
  limits: {
    maxSeats, maxEvaluationsPerMonth,
    maxDatasetStorageMb, maxProjectsPerTeam
  },
  usage: {
    currentSeats, evaluationsThisMonth,
    datasetStorageUsedMb
  },
  stripeCustomerId, stripeSubscriptionId,
  status: "active" | "trial" | "past_due" | "cancelled",
  trialEndsAt, currentPeriodEndsAt,
  createdAt, updatedAt
}
```

---

## SYS-6: Create Team

| Field | Description |
| --- | --- |
| **Actor** | Org Admin |
| **Goal** | Create a team within the organization to scope projects, presets, datasets, and evaluations |
| **Preconditions** | Organization is provisioned (SYS-5). Actor has `team.create` permission. |
| **Main flow** | 1. Org Admin provides team name and optional description. 2. System validates name uniqueness within the organization. 3. Creates `teams` document linked to the organization. 4. Creates a `memberships` document for the creating user with role `team_admin`. 5. Logs the event to `auditLogs`. |
| **Postconditions** | Team exists within the organization. The creator is the team admin. Team members can be invited. Projects can be created within the team. |
| **Alternatives** | Team name already exists in the org → return validation error. Org has reached team limit for its tier → return tier limit error with upgrade prompt. |

### Team Document Structure

```
{
  _id, organizationId,
  name, slug, description,
  createdBy,
  createdAt, updatedAt
}
```

---

## SYS-7: Invite & Onboard User

| Field | Description |
| --- | --- |
| **Actor** | Org Admin or Team Admin |
| **Goal** | Invite a user to join the organization (and optionally a team) with an assigned role |
| **Preconditions** | Organization exists (SYS-5). Actor has `member.invite` permission. RBAC roles are seeded (SYS-3). |
| **Main flow** | 1. Actor provides: invitee email, target role (`org_admin`, `org_member`, `team_admin`, `team_member`, `viewer`), and optionally a team assignment. 2. System validates: invitee is not already a member of the org with the same role, the role is valid for the scope (org-level vs. team-level), and the org has not exceeded its seat limit. 3. Creates an `invites` document with a secure random token and expiry (e.g., 7 days). 4. Sends an invitation email with a link containing the token. 5. Logs the invite event to `auditLogs`. |
| **Acceptance flow** | 1. Invitee clicks the invite link. 2. If the invitee has no account → redirected to registration with email pre-filled. After registration, the invite is accepted automatically. 3. If the invitee already has an account → prompted to log in, then the invite is accepted. 4. System validates the token (exists, not expired, not already accepted). 5. Creates a `memberships` document with the specified role and scope. 6. Marks the invite as accepted (`acceptedAt` timestamp). 7. Logs the acceptance event to `auditLogs`. |
| **Postconditions** | User is a member of the organization (and team, if specified) with the correct role. Invite is consumed and cannot be reused. |
| **Alternatives** | Token expired → return error, prompt actor to re-invite. Email already a member → return error with current role info. Org seat limit reached → return tier limit error. User declines → no action; invite expires via TTL. |

### Invite Document Structure

```
{
  _id, organizationId, teamId,
  email, role, token,
  invitedBy, expiresAt,
  acceptedAt, acceptedBy,
  createdAt
}
```

---

## SYS-8: Create Project

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer, Team Admin, or Org Admin |
| **Goal** | Create a project workspace within a team to organize presets, golden datasets, evaluations, and decisions for a specific AI initiative |
| **Preconditions** | Organization and team exist (SYS-5, SYS-6). Actor has `project.create` permission within the team. |
| **Main flow** | 1. Actor provides: project name, description, and the target team. 2. System validates name uniqueness within the team. 3. Creates a `projects` document linked to the organization and team. 4. Initializes empty containers for the project: presets list, datasets list, evaluations list, decision history. 5. Logs the event to `auditLogs`. |
| **Postconditions** | Project exists within the team. Team members with appropriate permissions can create presets, upload datasets, and run evaluations within the project. |
| **Alternatives** | Project name already exists in the team → return validation error. Team has reached project limit for its tier → return tier limit error. |

### Project Document Structure

```
{
  _id, organizationId, teamId,
  name, slug, description,
  status: "active" | "archived",
  createdBy,
  createdAt, updatedAt
}
```

---

## SYS-9: Configure System Settings & Feature Flags

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Configure platform-wide defaults, rate limits, and feature flags so the platform behaves correctly for all tenants |
| **Preconditions** | Superadmin is authenticated (SYS-1). Database schema is initialized (SYS-2). |
| **Main flow** | 1. Superadmin navigates to system configuration. 2. Configures platform defaults: default evaluation timeout, maximum concurrent evaluations per org, maximum golden dataset size, rate limits (API requests per minute per org), maintenance window schedule. **Operational:** environment must provide **Redis** (or equivalent) when **asynchronous evaluation orchestration** (BullMQ) is enabled; **Execution Plane** base URL and **internal service token** for callbacks must be configured per deployment (see [05-eval-pipeline.md](../02-architecture/05-eval-pipeline.md)). 3. Configures feature flags per tier: `enableCustomEvaluation` (Team+), `enableDriftMonitoring` (Platform+), `enableComplianceDashboard` (Enterprise), `enableSsoSaml` (Enterprise), `enableAuditExport` (Enterprise), `enableCostGuardrails` (Platform+). 4. Saves configuration to `systemConfig`. 5. Changes take effect immediately (or on next request cycle). 6. Logs all changes to `auditLogs`. |
| **Postconditions** | Platform operates within configured limits. Feature flags control tier-appropriate access. |
| **Alternatives** | Invalid configuration value → validation error with allowed range. Feature flag change affects active users → system queues the change for next session refresh or applies gracefully. |

### System Config Document Structure

```
{
  _id, key, value, valueType,
  scope: "global" | "tier" | "org",
  scopeId,
  description,
  updatedBy, updatedAt
}
```

### Default Feature Flags by Tier

| Feature Flag | Free | Team | Platform | Enterprise |
| --- | :---: | :---: | :---: | :---: |
| `enableModelRegistry` | Yes | Yes | Yes | Yes |
| `enablePresets` | Yes (limit 3) | Yes | Yes | Yes |
| `enableGoldenDatasets` | No | Yes | Yes | Yes |
| `enableCustomEvaluation` | No | Yes | Yes | Yes |
| `enableThreeTierRecommendations` | Yes (limit 5/mo) | Yes | Yes | Yes |
| `enableTcoDashboard` | No | No | Yes | Yes |
| `enableCostGuardrails` | No | No | Yes | Yes |
| `enableDriftMonitoring` | No | No | Yes | Yes |
| `enableCompliancePolicies` | No | No | No | Yes |
| `enableComplianceDashboard` | No | No | No | Yes |
| `enableAuditExport` | No | No | No | Yes |
| `enableSsoSaml` | No | No | No | Yes |
| `enableCustomRoles` | No | No | No | Yes |
| `enableApiAccess` | No | Yes | Yes | Yes |

---

## SYS-10: Set Up Billing & Subscription Tiers

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Define the subscription tiers with their limits, pricing, and feature entitlements so organizations can be correctly billed and gated |
| **Preconditions** | System configuration is initialized (SYS-9). Payment provider integration (Stripe) is configured. |
| **Main flow** | 1. Superadmin defines subscription tiers (or confirms seed data): **Free** — 1 org, 2 seats, 3 presets, no golden datasets, 5 recommendations/month. **Team** — 1 org, 10 seats, unlimited presets, 5 golden datasets (100MB), 50 evaluations/month. **Platform** — 1 org, 50 seats, unlimited presets, 25 golden datasets (1GB), 200 evaluations/month, TCO + drift + cost guardrails. **Enterprise** — unlimited seats, unlimited everything, compliance, SSO, audit export, custom roles, dedicated support. 2. Maps each tier to a Stripe product and price. 3. Configures usage tracking hooks (evaluation count, dataset storage, seat count). 4. Configures enforcement behavior: soft limits (warning at 80%, block at 100%) vs. hard limits. |
| **Postconditions** | Tiers are defined. New organizations are assigned a tier at provisioning. Usage is tracked and enforced. |
| **Alternatives** | Custom enterprise pricing → Superadmin creates a custom tier for the org. Mid-cycle tier change → prorated billing handled by Stripe. |

### Tier Limits Reference

| Limit | Free | Team | Platform | Enterprise |
| --- | --- | --- | --- | --- |
| Seats | 2 | 10 | 50 | Unlimited |
| Teams | 1 | 3 | 10 | Unlimited |
| Projects per team | 2 | 10 | 25 | Unlimited |
| Presets | 3 | Unlimited | Unlimited | Unlimited |
| Golden datasets | 0 | 5 | 25 | Unlimited |
| Dataset storage | 0 | 100 MB | 1 GB | 10 GB+ |
| Evaluations / month | 0 | 50 | 200 | Unlimited |
| Recommendations / month | 5 | Unlimited | Unlimited | Unlimited |
| API access | No | Yes | Yes | Yes |
| SSO/SAML | No | No | No | Yes |

---

## SYS-11: Provision API Keys

| Field | Description |
| --- | --- |
| **Actor** | Superadmin (system-level) or Org Admin (org-level) |
| **Goal** | Generate API keys for programmatic access to the platform (CI/CD pipelines, external integrations) |
| **Preconditions** | Organization exists (for org-level keys). Actor has `apikey.create` permission. |
| **Main flow** | 1. Actor requests a new API key, specifying: scope (`system` or `organization`), label (human-readable description), permissions (subset of the actor's own permissions), and optional expiry. 2. System generates a cryptographically secure random key. 3. System stores only the hashed key in the `apiKeys` collection, along with the key prefix (first 8 characters) for identification. 4. Returns the full key to the actor exactly once — it cannot be retrieved again. 5. Logs the creation event to `auditLogs` (without the key value). |
| **Postconditions** | API key is active and can be used for authenticated API requests within its permission scope. |
| **Alternatives** | Actor loses the key → must revoke and create a new one. Key reaches expiry → automatically deactivated. Org Admin revokes a key → key is marked as revoked with timestamp and reason. |

### API Key Document Structure

```
{
  _id, organizationId,
  prefix, hashedKey,
  label, scope: "system" | "organization",
  permissions: [],
  createdBy, revokedBy, revokedAt,
  expiresAt,
  lastUsedAt,
  status: "active" | "revoked" | "expired",
  createdAt
}
```

---

## SYS-12: Initialize Audit Log Infrastructure

| Field | Description |
| --- | --- |
| **Actor** | System (automated on deploy) |
| **Goal** | Establish the immutable audit log so every significant action across the platform is recorded from day one |
| **Preconditions** | Database schema is initialized (SYS-2). |
| **Main flow** | 1. Audit log collection is created with write-only semantics (application code cannot update or delete entries). 2. System configures audit middleware that intercepts and logs: authentication events (login, logout, failed login), **user account deletion (soft delete, per UC-1.11)**, membership changes (invite, accept, role change, removal, **deactivate, reactivate, delete, restore** per UC-1.10), organization lifecycle (create, suspend, deactivate), team and project CRUD, preset and dataset CRUD, evaluation runs and results, compliance policy changes, billing and tier changes, API key lifecycle (create, revoke), system configuration changes, permission and role modifications. 3. Each audit entry captures: timestamp, actor (userId or "system"), action (verb), resource type and ID, organization context, before/after state (for mutations), IP address and user agent, request correlation ID. 4. Configures retention policy (e.g., 3 years for enterprise, 1 year for other tiers). |
| **Postconditions** | Every significant platform action is recorded. Audit logs are immutable and queryable. Retention is enforced. |
| **Alternatives** | Audit write fails → event is queued for retry (never silently dropped). Storage limits approached → alert Superadmin, archive older logs to cold storage. |

### Audit Log Document Structure

```
{
  _id, organizationId,
  actor: { userId, type: "user" | "system" | "apikey" },
  action, resourceType, resourceId,
  before: {}, after: {},
  metadata: { ip, userAgent, correlationId },
  timestamp
}
```

---

## System Use Case to Application Use Case Mapping

This table shows which system use cases are prerequisites for which application-level use cases (see [user-stories-by-module.md](user-stories-by-module.md)).

| System Use Case | Required By (Application Use Cases) |
| --- | --- |
| SYS-1: Bootstrap Superadmin | UC-0.1, UC-0.2, UC-0.3, UC-0.4 (all Superadmin operations) |
| SYS-2: Initialize Schema | Everything — no feature works without the data layer |
| SYS-3: Seed RBAC | All use cases — authorization is checked on every request |
| SYS-4: Seed Model Registry | UC-1.2 (Browse Registry), UC-1.3 (Presets), UC-1.4 (Analysis), UC-1.5 (Recommendations) |
| SYS-5: Provision Organization | UC-1.1 (Onboard Org), UC-1.10 (Manage Users), all org-scoped features |
| SYS-6: Create Team | UC-1.3 (Presets), UC-1.6 (Datasets), UC-1.7 (Evaluations), all team-scoped features |
| SYS-7: Invite & Onboard User | UC-1.1 (Onboard Org), UC-1.10 (Manage Users), UC-3.6 (SSO) |
| SYS-8: Create Project | UC-1.3 (Presets), UC-1.6 (Datasets), UC-1.7 (Evaluations), UC-1.9 (Decision History) |
| SYS-9: System Settings | UC-0.3 (Platform Health), feature gating across all tiers |
| SYS-10: Billing & Tiers | UC-0.4 (Billing), tier enforcement, usage limits |
| SYS-11: API Keys | UC-3.8 (Integration Channels), CI/CD access, external integrations |
| SYS-12: Audit Log Infrastructure | UC-1.9 (Decision History), UC-3.3 (Audit Reports), UC-3.4 (Governance Trail) |

---

## Implementation Priority

These system use cases should be implemented in roughly this order. Items at the same level can be parallelized.

### Phase 1 — Core Infrastructure (must ship before any feature)

| Priority | Use Case | Rationale |
| --- | --- | --- |
| 1 | SYS-2: Initialize Schema | Nothing works without the data layer |
| 2 | SYS-3: Seed RBAC | Authorization is required for every request |
| 3 | SYS-1: Bootstrap Superadmin | Platform needs an administrator |
| 4 | SYS-12: Audit Logs | Must be recording from the first action |

### Phase 2 — Tenant Lifecycle (must ship before Tier 1 MVP)

| Priority | Use Case | Rationale |
| --- | --- | --- |
| 5 | SYS-5: Provision Organization | Customers need tenants before they can do anything |
| 6 | SYS-7: Invite & Onboard User | Org Admins need to bring their teams |
| 7 | SYS-6: Create Team | Teams scope all Tier 1 features |
| 8 | SYS-8: Create Project | Projects organize evaluations and presets |

### Phase 3 — Platform Operations (must ship before Tier 1 MVP)

| Priority | Use Case | Rationale |
| --- | --- | --- |
| 9 | SYS-4: Seed Model Registry | Registry is the data foundation for all recommendations |
| 10 | SYS-9: System Settings | Feature flags control tier access |
| 11 | SYS-10: Billing & Tiers | Usage enforcement prevents abuse on free tier |
| 12 | SYS-11: API Keys | Required for external integrations and CI/CD |

---

## Non-Functional Requirements

These constraints apply across all system use cases.

| Requirement | Target |
| --- | --- |
| **Idempotency** | All seed/migration operations are safe to re-run |
| **Multi-tenancy isolation** | Every query on tenant-scoped data includes `organizationId` — no exceptions |
| **Audit coverage** | 100% of state-changing operations are logged |
| **Zero-downtime migrations** | Schema changes must be backward-compatible during rolling deploys |
| **Seed data versioning** | Seed scripts track version numbers to support incremental updates |
| **Secret management** | No credentials in code or config files — use environment variables or vault |
| **Index-first design** | Every collection has indexes designed for its primary query patterns before data is written |
| **Evaluation orchestration** | Tier 1+ custom evaluations assume **Redis/BullMQ** and a reachable **Execution Plane**; Control Plane remains authoritative for persistence via callbacks |
