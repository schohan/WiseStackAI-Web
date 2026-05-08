# Tier 0: Platform Foundation (Internal)

> **Canonical spec** for this tier. Single source of truth — edit here. See [README.md](README.md) for index.

**Purpose:** Infrastructure use cases required for the platform to operate. Not customer-facing features — these are the internal capabilities that enable all other tiers.

**Build first.** No tier can function without these.

---

### UC-0.1: Provision a Customer Organization

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Create a new customer organization (tenant) so their team can begin using WiseStackAI |
| **Preconditions** | Customer has signed up or been approved for onboarding |
| **Main flow** | 1. Superadmin navigates to tenant management. 2. Creates a new organization with name, billing tier, and usage limits. 3. System provisions the tenant in the **shared** platform database: `organizations` + billing defaults + default team; **logical isolation** via `organizationId` on all tenant-scoped data (not a separate database per customer unless a future enterprise deployment model says otherwise). 4. System generates an invite link for the Org Admin. 5. Superadmin sends invite to the customer's designated Org Admin. |
| **Postconditions** | Organization exists with default settings. Org Admin can log in and begin setup. |
| **Alternatives** | Organization already exists (error). Billing tier requires manual approval (pending state). |

---

### UC-0.2: Manage the Global Model Registry

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Keep the global model registry current so all customers see accurate, up-to-date model data |
| **Preconditions** | Platform is operational |
| **Main flow** | 1. Superadmin adds a new provider or model to the global registry. 2. Enters or updates metadata: pricing (input/output tokens), capabilities, context windows, benchmarks (MMLU, HumanEval, etc.), deployment options, and compliance metadata. 3. Sets refresh schedule (manual or automated scrape). 4. Publishes update — all customer organizations immediately see the new/updated data. |
| **Postconditions** | 100+ models tracked with current pricing, capabilities, benchmarks, and compliance metadata. |
| **Alternatives** | Automated scrape detects a pricing change → flags for Superadmin review before publishing. Model deprecated → Superadmin marks as deprecated, triggers drift alerts for affected customers. |

---

### UC-0.3: Monitor Platform Health

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Ensure the platform is operating reliably for all customer organizations |
| **Preconditions** | Platform is deployed |
| **Main flow** | 1. Superadmin views system health dashboard (uptime, API latency, error rates, active tenants). 2. Identifies anomalies (spike in errors, degraded performance). 3. Drills into affected tenant or service. 4. Takes corrective action (restart service, scale resources, notify affected customers). |
| **Postconditions** | Platform issues are resolved before customer impact. |
| **Alternatives** | Automated alerting notifies Superadmin before manual check. Maintenance window requires scheduling and customer notification. |

---

### UC-0.4: Manage Billing and Subscriptions

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Manage subscription tiers, usage tracking, and invoicing across all organizations |
| **Preconditions** | Organizations are provisioned |
| **Main flow** | 1. Superadmin views billing dashboard across all organizations. 2. Reviews usage against tier limits (evaluations run, datasets uploaded, seats used). 3. Upgrades/downgrades tier at customer request. 4. Resolves billing disputes or overages. |
| **Postconditions** | All organizations are on correct tiers with accurate billing. |
| **Alternatives** | Organization exceeds usage limits → system enforces soft limits (warning) or hard limits (feature gating). |

---

### UC-0.5: Manage Tenant from Detail Page

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Add, manage, activate, deactivate, or add credits for a tenant from the tenant detail page so all lifecycle and billing actions are available in one place |
| **Preconditions** | Superadmin is logged in. Tenant exists. |
| **Main flow** | 1. Superadmin navigates to **app/admin/tenants/<id>** (tenant detail page). 2. Views tenant info: name, slug, status, plan, member/team counts, billing (plan, status, usage, credit balance). 3. **Edit:** updates name, settings, or plan via form; system persists and audits. 4. **Activate:** clicks Activate for a suspended tenant; system sets status to active and audits. 5. **Deactivate/Suspend:** clicks Suspend; enters reason (required); confirms; system revokes access and audits. 6. **Add credits:** enters credit amount and optional reason; submits; system adds to tenant billing account and records in audit. |
| **Postconditions** | Tenant metadata, status, plan, or credit balance is updated as requested. All actions are recorded in the governance audit trail. |
| **Alternatives** | Suspend requires a reason. Add-credits may have policy limits (e.g. max per transaction). Billing plan change may use existing PUT admin billing endpoint. |

---

## System use cases (Tier 0)

Tier 0 also includes **system use cases (SYS-1–SYS-12)** — infrastructure and bootstrap prerequisites that must be implemented before any application feature can function. They are part of the same tiered release as UC-0.1–UC-0.5.

| ID | Use case | Actor |
| --- | --- | --- |
| SYS-1 | Bootstrap Superadmin account | System / DevOps |
| SYS-2 | Initialize database schema & indexes | System |
| SYS-3 | Seed RBAC roles & permissions | System |
| SYS-4 | Seed global model registry | System / Superadmin |
| SYS-5 | Provision organization (tenant) | Superadmin |
| SYS-6 | Create team | Org Admin |
| SYS-7 | Invite & onboard user | Org Admin / Team Admin |
| SYS-8 | Create project | AI/ML Engineer / Team Admin / Org Admin |
| SYS-9 | Configure system settings & feature flags | Superadmin |
| SYS-10 | Set up billing & subscription tiers | Superadmin |
| SYS-11 | Provision API keys | Superadmin / Org Admin |
| SYS-12 | Initialize audit log infrastructure | System |

**Full spec:** [use-cases-system.md](use-cases-system.md)

---
