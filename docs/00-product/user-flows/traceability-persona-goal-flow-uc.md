# Persona → Goal → Flow → Use Case Mapping (All Tiers — Tiered Releases)

**Scope:** This document maps **all** use cases as **tiered releases**: **Tier 0** (platform foundation + **system use cases SYS-1–SYS-12**), **Tier 1** (MVP), **Tier 2** (Platform/FinOps + **purchase/upgrade UC-P.1–UC-P.5**), and **Tier 3** (Enterprise governance). Every use case appears in at least one flow and is traceable by persona or actor.

**Note:** Superadmin flows **Assume role / Impersonate** (5.1, 5.2), **View tenant audit data** (6.1), and **Manage system-level users** (7.1) in [superadmin-user-flows.md](./superadmin-user-flows.md) are documented there but have no dedicated use case IDs in the canonical index; they are operational support flows.

---

## Traceability Matrix

| Persona | Goal | Flow | Use Cases | Tiers | Services |
| --- | --- | --- | --- | --- | --- |
| Superadmin | Ensure every customer has a healthy, correctly configured tenant | Provision new customer organization | UC-0.1 | 0 | Tenant Management |
| Superadmin | Ensure every customer has a healthy, correctly configured tenant | Manage tenant from detail page | UC-0.5 | 0 | Tenant Management |
| Superadmin | Keep global model registry current | Manage global model registry | UC-0.2 | 0 | Model Registry |
| Superadmin | Ensure platform operates reliably | Monitor platform health | UC-0.3 | 0 | Platform Monitoring |
| Superadmin | Manage subscriptions and billing across organizations | Manage billing and subscriptions | UC-0.4 | 0 | Billing |
| Org Admin | Fully onboard organization and enforce access | Onboard organization and invite team | UC-1.1 | 1 | Organization Onboarding, Teams |
| Org Admin | Control who has access and what they can do | Manage organization users and roles | UC-1.10 | 1 | User Management, RBAC |
| Engineering Leader | Understand health, cost, compliance of all deployments in minutes | Review dashboard, approve recommendations, export reports | UC-1.5, UC-1.8, UC-1.9 | 1 | Recommendations, Reports, Decision History |
| AI/ML Engineer | Evaluate new models against production workload quickly | Browse and filter model registry | UC-1.2 | 1 | Model Registry |
| AI/ML Engineer | Define requirements once and get structured recommendations | Create and manage presets | UC-1.3 | 1 | Presets |
| AI/ML Engineer | Compare models across dimensions in one view | Run multi-dimensional model analysis | UC-1.4 | 1 | Evaluations, Model Registry |
| AI/ML Engineer | Get data-grounded trade-off options | Get three-tier recommendations | UC-1.5 | 1 | Recommendations |
| AI/ML Engineer | Ground evaluations in actual workload | Upload and manage golden datasets | UC-1.6 | 1 | Golden Datasets |
| AI/ML Engineer | Produce application-specific performance reports | Run custom evaluation against golden dataset | UC-1.7 | 1 | Evaluations |
| AI/ML Engineer | Share results and get stakeholder approval | Share and export evaluation results | UC-1.8 | 1 | Reports, Decision History |
| AI/ML Engineer | Review past decisions and rationale | View decision history | UC-1.9 | 1 | Decision History |
| Platform Lead | Monitor compliance and evaluation outcomes across org | Review recommendations and decision history | UC-1.5, UC-1.8, UC-1.9 | 1 | Recommendations, Reports, Decision History |
| Finance User | Forecast spend and document cost reduction | Review budget recommendations and export reports | UC-1.5, UC-1.8 | 1 | Recommendations, Reports |
| Org Admin | Enable paid plan, credits, and subscription management | Upgrade to paid account; manage payment and invoices | UC-P.1, UC-P.3, UC-P.5 | 2 | Billing |
| Org Admin | Enable optional drift tracking for the org | Subscribe to or cancel drift tracking add-on | UC-P.4 | 2 | Billing |
| AI/ML Engineer | Run evaluations using org credits | View credit balance and use credits for evaluations | UC-P.2 | 2 | Billing |
| Finance User | Understand TCO and overspend across AI initiatives | View TCO dashboard; analyze cost by team/project | UC-2.1 | 2 | Billing (TCO) |
| Finance User | Forecast AI spend and document cost reduction | Model cost simulation and scenario modeling | UC-2.2 | 2 | Billing, Analysis |
| Finance User | Produce CFO-ready cost reports | Export and schedule financial reports | UC-2.6 | 2 | Report |
| Platform Lead | Prevent cost sprawl; enforce budget limits | Set cost guardrails | UC-2.3 | 2 | Billing, System-config |
| Platform Lead | Get proactive alerts when AI landscape changes | Configure drift monitoring and alerts | UC-2.4 | 2 | Drift |
| Platform Lead | Triage and act on drift events | Receive and act on drift alert | UC-2.5 | 2 | Drift, Notification |
| AI/ML Engineer | Respond to drift (cheaper/better option or deprecation) | Receive and act on drift alert | UC-2.5 | 2 | Drift, Notification |
| Finance User | Act on economic drift (savings opportunity) | Receive and act on economic drift alert | UC-2.5 | 2 | Drift, Notification |
| Platform Lead | Portfolio-level preset optimization | Manage presets with multi-workload support | UC-2.7 | 2 | Preset |
| AI/ML Engineer | Multi-workload presets and portfolio view | Manage presets with multi-workload support | UC-2.7 | 2 | Preset |
| Platform Lead | Enforce org-wide compliance; filter non-compliant models | Configure compliance policies | UC-3.1 | 3 | Compliance |
| Platform Lead | Enforce geographic data processing requirements | Configure data residency filtering | UC-3.5 | 3 | Compliance |
| Platform Lead | Monitor compliance posture across deployments | View compliance dashboard | UC-3.2 | 3 | Compliance |
| Engineering Leader | Monitor compliance at a glance | View compliance dashboard | UC-3.2 | 3 | Compliance |
| Engineering Leader | Document decisions for board/regulator/auditor | Generate audit-ready reports | UC-3.3 | 3 | Report |
| Platform Lead | Document decisions and compliance for audit | Generate audit-ready reports | UC-3.3 | 3 | Report |
| Engineering Leader | Answer who approved what, what data, why | Review governance audit trail | UC-3.4 | 3 | Audit |
| Platform Lead | Answer who approved what, what data, why | Review governance audit trail | UC-3.4 | 3 | Audit |
| Org Admin | Review org audit and compliance | Review governance audit trail | UC-3.4 | 3 | Audit |
| Org Admin | Integrate corporate identity provider | Configure SSO/SAML integration | UC-3.6 | 3 | Auth |
| Org Admin | Define granular access and approval workflows | Configure RBAC (with Platform Lead) | UC-3.7 | 3 | RBAC, Membership |
| Platform Lead | Set approval workflows and custom roles | Configure RBAC (with Org Admin) | UC-3.7 | 3 | RBAC, Membership |
| Platform Lead | Route alerts and events to Slack, Jira, webhooks | Configure integration channels | UC-3.8 | 3 | Api-key, Webhook, Notification |
| Org Admin | Connect integrations for the org | Configure integration channels | UC-3.8 | 3 | Api-key, Webhook, Notification |
| System / DevOps | Create initial Superadmin so platform can be administered | Bootstrap Superadmin account | SYS-1 | 0 | Admin, Auth |
| System | Create collections, indexes, constraints | Initialize database schema & indexes | SYS-2 | 0 | db/migrations |
| System | Populate default roles and permissions | Seed RBAC roles & permissions | SYS-3 | 0 | RBAC, Membership |
| System / Superadmin | Populate model registry for evaluations | Seed global model registry | SYS-4 | 0 | Model-registry |
| Superadmin | Create tenant with isolated data and Org Admin | Provision organization (tenant) | SYS-5 | 0 | Organization, Admin |
| Org Admin | Scope projects, presets, datasets per team | Create team | SYS-6 | 0 | Team, Organization |
| Org Admin / Team Admin | Invite user to org/team with role | Invite & onboard user | SYS-7 | 0 | Invite, Membership, Auth |
| AI/ML Engineer / Team Admin | Create workspace for presets, datasets, evaluations | Create project | SYS-8 | 0 | Project |
| Superadmin | Configure platform defaults, rate limits, feature flags | Configure system settings & feature flags | SYS-9 | 0 | System-config |
| Superadmin | Define subscription tiers, limits, pricing | Set up billing & subscription tiers | SYS-10 | 0 | Billing |
| Superadmin / Org Admin | Generate keys for programmatic access | Provision API keys | SYS-11 | 0 | Api-key |
| System | Establish immutable audit log from day one | Initialize audit log infrastructure | SYS-12 | 0 | Audit |

**Tiers legend:** **0** = Tier 0 (Platform Foundation, incl. SYS-1–SYS-12); **1** = Tier 1 (Team Plan / MVP); **2** = Tier 2 (Platform / FinOps, incl. UC-P.1–UC-P.5 purchase/upgrade); **3** = Tier 3 (Enterprise Governance). All use cases are part of tiered releases.

---

## Persona: Superadmin

### Goal G-1: Ensure every customer has a healthy, correctly configured tenant

**Description:** Provision and manage customer organizations so each has an isolated tenant, correct settings, and a designated Org Admin who can begin setup.

---

#### Flow F-1: Provision new customer organization

**Trigger:** New customer signed up or approved for onboarding.

**User Steps:**

1. Superadmin navigates to tenant management.
2. Creates a new organization with name, billing tier, and usage limits.
3. System provisions isolated tenant (database, storage, config).
4. System generates an invite link for the Org Admin.
5. Superadmin sends invite to the customer's designated Org Admin.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–5 | UC-0.1 | Provision a Customer Organization | 0 |

**Tiers impacted:** 0

**Problems Addressed (if defined in Tier 1):** — (Tier 0)

**Services:** Tenant Management

---

#### Flow F-2: Manage tenant from detail page

**Trigger:** Need to edit, activate, deactivate, or add credits for a tenant.

**User Steps:**

1. Superadmin navigates to app/admin/tenants/<id> (tenant detail page).
2. Views tenant info: name, slug, status, plan, member/team counts, billing.
3. Performs action: Edit (name, settings, plan), Activate, Suspend (with reason), or Add credits.
4. System persists changes and records in audit trail.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–4 | UC-0.5 | Manage Tenant from Detail Page | 0 |

**Tiers impacted:** 0

**Problems Addressed (if defined in Tier 1):** — (Tier 0)

**Services:** Tenant Management

---

### Goal G-2: Keep global model registry current

**Description:** Maintain the global model registry so all customers see accurate model data (pricing, capabilities, benchmarks, compliance).

---

#### Flow F-3: Manage global model registry

**Trigger:** New provider/model to add, or metadata/pricing update needed.

**User Steps:**

1. Superadmin adds a new provider or model to the global registry (or updates existing).
2. Enters or updates metadata: pricing, capabilities, context windows, benchmarks, deployment options, compliance metadata.
3. Sets refresh schedule (manual or automated).
4. Publishes update; all organizations see the new/updated data.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–4 | UC-0.2 | Manage the Global Model Registry | 0 |

**Tiers impacted:** 0

**Problems Addressed (if defined in Tier 1):** — (Tier 0)

**Services:** Model Registry

---

### Goal G-3: Ensure platform operates reliably for all customers

**Description:** Monitor platform health and resolve issues before they impact customer organizations.

---

#### Flow F-4: Monitor platform health

**Trigger:** Routine check or automated alert (errors, latency).

**User Steps:**

1. Superadmin views system health dashboard (uptime, API latency, error rates, active tenants).
2. Identifies anomalies (spike in errors, degraded performance).
3. Drills into affected tenant or service.
4. Takes corrective action (restart, scale, notify affected customers).

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–4 | UC-0.3 | Monitor Platform Health | 0 |

**Tiers impacted:** 0

**Problems Addressed (if defined in Tier 1):** — (Tier 0)

**Services:** Platform Monitoring

---

### Goal G-4: Manage subscriptions and billing across all organizations

**Description:** Ensure all organizations are on correct tiers with accurate usage tracking and invoicing.

---

#### Flow F-5: Manage billing and subscriptions

**Trigger:** Need to review usage, change tier, or resolve billing.

**User Steps:**

1. Superadmin views billing dashboard across all organizations.
2. Reviews usage against tier limits (evaluations, datasets, seats).
3. Upgrades or downgrades tier at customer request.
4. Resolves billing disputes or overages.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–4 | UC-0.4 | Manage Billing and Subscriptions | 0 |

**Tiers impacted:** 0

**Problems Addressed (if defined in Tier 1):** — (Tier 0)

**Services:** Billing

---

## Persona: Org Admin

### Goal G-5: Fully onboard organization and enforce access

**Description:** Set up the organization and invite team members so they can start using WiseStackAI with correct roles and teams.

---

#### Flow F-6: Onboard organization and invite team

**Trigger:** Org Admin has received invite from Superadmin or self-registered.

**User Steps:**

1. Org Admin logs in and completes organization profile (name, industry, size).
2. Configures basic settings (default preferences, timezone).
3. Creates team(s) within the organization.
4. Invites users via email, assigning roles (Engineer, Leader, Viewer).
5. Invited users accept and create accounts.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–5 | UC-1.1 | Onboard Organization and Invite Team | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** — (not specified for UC-1.1)

**Services:** Organization Onboarding, Teams

---

### Goal G-6: Control who has access to the organization and what they can do

**Description:** Invite, remove, assign roles, and assign users to teams so access is correct and logged.

---

#### Flow F-7: Manage organization users and roles

**Trigger:** New user to invite, or role/team change or deactivation needed.

**User Steps:**

1. Org Admin navigates to user management.
2. Invites a new user via email and assigns a role (Engineer, Leader, Viewer).
3. Assigns user to one or more teams.
4. User accepts invite and gains scoped access.
5. Org Admin can later change roles, reassign teams, or deactivate users.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–5 | UC-1.10 | Manage Organization Users and Roles | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** — (not specified for UC-1.10)

**Services:** User Management, RBAC

**Team flows (covered by UC-1.1 and UC-1.10):** Create team, Invite to team, Accept/Reject invitation, Remove from team are described in [org-admin-user-flows.md](./org-admin-user-flows.md) (Flows 3.1–3.5) and [aiml-engineer-user-flows.md](./aiml-engineer-user-flows.md) (Flows 6.1–6.5). They are not separate use case IDs; onboarding and user/role management subsume these flows.

---

## Persona: Engineering Leader

### Goal G-7: Understand health, cost, and compliance of all AI deployments in minutes

**Description:** Use dashboards and recommendations to review status, approve high-stakes decisions, and export audit-ready reports.

---

#### Flow F-8: Review executive dashboard, approve recommendations, export reports

**Trigger:** Regular review or notification of new recommendations to approve.

**User Steps:**

1. Engineering Leader opens the Executive Dashboard (summary of initiatives, model selections, cost trends, compliance).
2. Reviews three-tier recommendations (Performance, Budget, Balanced) for high-stakes decisions.
3. Approves or overrides a recommendation; override reason is logged.
4. Opens a completed evaluation report shared by an Engineer.
5. Exports report as PDF or CSV for board/regulatory review.
6. Opens decision history; searches by date, project, model, or team member; reviews rationale for past decisions.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 2–3 | UC-1.5 | Get Three-Tier Recommendations | 1 |
| 4–5 | UC-1.8 | Share and Export Evaluation Results | 1 |
| 6 | UC-1.9 | View Decision History | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P1 (Decision complexity), P4 (Cost leakage) for UC-1.5; P5 (Fragmented tooling) for UC-1.8; P5 (Fragmented tooling) for UC-1.9.

**Services:** Recommendations, Reports, Decision History

---

## Persona: AI/ML Engineer

### Goal G-8: Evaluate new models against production workload in under 10 minutes

**Description:** Use presets, golden datasets, and evaluations to get data-backed model selection without manual trial-and-error.

---

#### Flow F-9: Browse and filter model registry

**Trigger:** Need to explore available models before creating a preset or running an evaluation.

**User Steps:**

1. Engineer opens the model registry.
2. Browses models with metadata: provider, pricing, context window, capabilities, benchmark scores, deployment options.
3. Filters by provider, price range, context window, benchmark threshold, compliance.
4. Sorts by price, performance, or latency.
5. Views detailed model profile with benchmark breakdowns and pricing history.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–5 | UC-1.2 | Browse and Filter the Model Registry | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P1

**Services:** Model Registry

---

#### Flow F-10: Create and manage presets

**Trigger:** New initiative or reusable requirements profile needed.

**User Steps:**

1. Engineer creates a new preset with a descriptive name (e.g., "Customer Support Chatbot — HIPAA").
2. Defines requirements: task type, performance thresholds, latency, budget ceiling, compliance, preferred/excluded providers, deployment constraints.
3. Saves the preset to the team workspace.
4. System matches preset against the model registry and returns ranked recommendations.
5. Engineer may share the preset with the team or make it an org-wide template.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–5 | UC-1.3 | Create and Manage Presets | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P1, P5

**Services:** Presets

---

#### Flow F-11: Run multi-dimensional model analysis

**Trigger:** Need to compare candidate models across performance, cost, compliance, latency.

**User Steps:**

1. Engineer selects a preset or manually picks 2–10 models to compare.
2. System generates multi-dimensional comparison (performance, cost, compliance, latency).
3. Engineer views comparison table and interactive charts.
4. Drills into any dimension for detailed breakdown.
5. Filters or re-ranks by priority dimension.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–5 | UC-1.4 | Run Multi-Dimensional Model Analysis | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P1

**Services:** Evaluations, Model Registry

---

#### Flow F-12: Get three-tier recommendations

**Trigger:** Preset exists or multi-dimensional analysis has been run; need structured trade-off options.

**User Steps:**

1. System generates three recommendations: Performance, Budget, Balanced.
2. Each recommendation includes model/provider, projected cost, performance scores, compliance, latency, rationale.
3. Engineer reviews and selects one, or shares all three with Engineering Leader for approval.
4. Selected recommendation is saved to decision history.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–4 | UC-1.5 | Get Three-Tier Recommendations | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P1, P4

**Services:** Recommendations

---

#### Flow F-13: Upload and manage golden datasets

**Trigger:** Need domain-specific test data for evaluations.

**User Steps:**

1. Engineer creates a new golden dataset with name and description.
2. Uploads sample documents: input prompts, expected outputs (ground truth), evaluation criteria.
3. System validates format and displays summary (row count, stats).
4. Engineer versions the dataset (e.g., v1.0).
5. Dataset is available for all team evaluations.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–5 | UC-1.6 | Upload and Manage Golden Datasets | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P2

**Services:** Golden Datasets

---

#### Flow F-14: Run custom evaluation against golden dataset

**Trigger:** Golden dataset and model selection (preset or manual) are ready.

**User Steps:**

1. Engineer selects models to evaluate (from preset or manual selection).
2. Selects the golden dataset.
3. Configures evaluation parameters: metrics, runs per sample, inference settings.
4. Initiates the evaluation run.
5. System executes each model against every sample and scores against ground truth.
6. System generates report: per-sample scores, aggregate metrics, model comparison, failure analysis.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–6 | UC-1.7 | Run Custom Evaluation Against Golden Dataset | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P2, P1

**Services:** Evaluations

---

#### Flow F-15: Share and export evaluation results

**Trigger:** Evaluation completed; need to share with team or stakeholders.

**User Steps:**

1. Engineer opens a completed evaluation report.
2. Shares within the platform (specific users, teams, or org).
3. Exports as PDF or CSV for external stakeholders.
4. Engineering Leader (or other stakeholder) receives notification, reviews three-tier recommendations, approves or requests changes.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–4 | UC-1.8 | Share and Export Evaluation Results | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P5

**Services:** Reports, Decision History

---

#### Flow F-16: View decision history

**Trigger:** Need to review past decisions, rationale, or onboard from team history.

**User Steps:**

1. Engineer opens decision history for their team or organization.
2. Browses chronological log: model/provider selected, preset used, dataset, who decided, three-tier options, rationale.
3. Searches by date, project, model, or team member.
4. Clicks into a decision to see the full evaluation report.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–4 | UC-1.9 | View Decision History | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P5

**Services:** Decision History

---

## Persona: Platform Lead

### Goal G-9: Monitor compliance and evaluation outcomes across the organization

**Description:** Review recommendations and decision history to ensure deployments align with org policies (read-only within Tier 0 + Tier 1 scope).

---

#### Flow F-17: Review recommendations and decision history

**Trigger:** Regular review of org-wide evaluation outcomes and decisions.

**User Steps:**

1. Platform Lead opens shared evaluation reports and three-tier recommendations (read-only).
2. Reviews decision history across teams: which model was selected, preset, dataset, rationale.
3. Searches by date, project, or team to assess compliance posture and consistency with guardrails.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1 | UC-1.5 | Get Three-Tier Recommendations | 1 |
| 1–2 | UC-1.8 | Share and Export Evaluation Results | 1 |
| 2–3 | UC-1.9 | View Decision History | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P1, P4 (UC-1.5); P5 (UC-1.8, UC-1.9)

**Services:** Recommendations, Reports, Decision History

---

## Persona: Finance User

### Goal G-10: Forecast AI spend and document cost reduction

**Description:** Use budget-focused recommendations and exported reports for forecasting and CFO-ready documentation.

---

#### Flow F-18: Review budget recommendations and export reports

**Trigger:** Need to review cost options or produce financial reports.

**User Steps:**

1. Finance User opens cost/report views (read-only).
2. Reviews three-tier recommendations with focus on Budget option and cost trade-offs.
3. Opens shared evaluation reports that include cost and TCO-related data.
4. Exports financial reports for CFO review, budget planning, or procurement justification.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 2 | UC-1.5 | Get Three-Tier Recommendations | 1 |
| 3–4 | UC-1.8 | Share and Export Evaluation Results | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P1, P4 (UC-1.5); P5 (UC-1.8)

**Services:** Recommendations, Reports

---

## Purchase and Upgrade (Tier 2)

Purchase use cases (UC-P.1–UC-P.5) are part of **Tier 2**. Primary actors: **Org Admin** (billing owner), **AI/ML Engineer** (credit consumption). Flows are in [purchase-and-upgrade-user-flows.md](./purchase-and-upgrade-user-flows.md); use cases in [tier2.md](../use-cases/tier2.md).

### Goal: Enable paid plan, credits, and subscription management (Org Admin)

#### Flow F-19: Upgrade to paid account and manage subscription

**Trigger:** Org needs more capacity, seats, or features; or payment/invoice/cancel needed.

**User Steps:**

1. Org Admin opens Billing / Subscription; views current plan and usage.
2. Upgrades from free to paid (or to higher tier): selects plan, enters/confirms payment method, confirms.
3. Views and uses evaluation credits: balance in header/dashboard; when running evaluation, sees estimated credit cost and confirms; credits deducted after run.
4. Purchases or top-up credits: Billing → Credits, select pack or amount, confirm; balance updated.
5. Updates payment method or views invoices: Billing → Payment method / Invoices; download or view past invoices.
6. Cancels or downgrades subscription: Cancel/Downgrade; confirm; active until period end, then reverts.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 2 | UC-P.1 | Upgrade to a Paid Account | 2 |
| 3 | UC-P.2 | View and Use Evaluation Credits | 2 |
| 4 | UC-P.3 | Purchase or Top-Up Evaluation Credits | 2 |
| 5–6 | UC-P.5 | Manage Subscription and Payment Method | 2 |

**Tiers impacted:** 2

**Services:** Billing

---

### Goal: Enable optional drift tracking (Org Admin)

#### Flow F-20: Subscribe to or cancel drift tracking add-on

**Trigger:** Org wants proactive drift alerts; or to cancel add-on.

**User Steps:**

1. Org Admin (or Platform Lead) opens Billing → Add-ons.
2. Enables Drift tracking add-on; confirms; add-on active, billed with subscription.
3. Or cancels add-on; effective at end of billing period.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 2–3 | UC-P.4 | Subscribe to Drift Tracking (Optional Add-On) | 2 |

**Tiers impacted:** 2

**Services:** Billing

---

### Goal: Run evaluations using org credits (AI/ML Engineer)

#### Flow F-21: View credit balance and use credits for evaluations

**Trigger:** Engineer runs evaluations; needs to see balance and consume credits.

**User Steps:**

1. Engineer sees credit balance in header or Billing.
2. When starting evaluation, sees estimated credit cost; confirms and runs.
3. System deducts credits on success; balance and history updated.

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–3 | UC-P.2 | View and Use Evaluation Credits | 2 |

**Tiers impacted:** 2

**Services:** Billing

---

## Tier 2: Platform / FinOps

Tier 2 use cases are documented in [finance-user-user-flows.md](./finance-user-user-flows.md), [platform-lead-user-flows.md](./platform-lead-user-flows.md), [engineering-leader-user-flows.md](./engineering-leader-user-flows.md), and [aiml-engineer-user-flows.md](./aiml-engineer-user-flows.md). Spec: [use-cases/tier2.md](../use-cases/tier2.md).

### Finance User — TCO, simulation, reports, drift

| Flow reference | Use Cases | Tiers impacted |
| --- | --- | --- |
| View TCO dashboard; analyze cost by team/project | UC-2.1 | 2 |
| Model cost simulation and forecasting; scenario modeling | UC-2.2 | 2 |
| Export financial reports; schedule recurring reports | UC-2.6 | 2 |
| Receive and act on economic drift alert; review drift digest | UC-2.5 | 2 |

### Platform Lead — Guardrails, drift, multi-workload

| Flow reference | Use Cases | Tiers impacted |
| --- | --- | --- |
| Set cost guardrails | UC-2.3 | 2 |
| Configure drift monitoring and alerts | UC-2.4 | 2 |
| Receive and act on drift alert | UC-2.5 | 2 |
| Manage presets with multi-workload support | UC-2.7 | 2 |

### AI/ML Engineer — Drift, multi-workload

| Flow reference | Use Cases | Tiers impacted |
| --- | --- | --- |
| Receive and act on drift alert | UC-2.5 | 2 |
| Manage presets with multi-workload support | UC-2.7 | 2 |

---

## Tier 3: Enterprise Governance

Tier 3 use cases are documented in [platform-lead-user-flows.md](./platform-lead-user-flows.md), [org-admin-user-flows.md](./org-admin-user-flows.md), and [engineering-leader-user-flows.md](./engineering-leader-user-flows.md). Spec: [use-cases/tier3.md](../use-cases/tier3.md).

### Platform Lead — Compliance, audit, integrations

| Flow reference | Use Cases | Tiers impacted |
| --- | --- | --- |
| Configure organization-wide compliance policies | UC-3.1 | 3 |
| Configure data residency filtering | UC-3.5 | 3 |
| View compliance dashboard | UC-3.2 | 3 |
| Review governance audit trail | UC-3.4 | 3 |
| Generate audit-ready reports | UC-3.3 | 3 |
| Configure approval workflows (with Org Admin) | UC-3.7 | 3 |
| Configure integration channels | UC-3.8 | 3 |

### Org Admin — SSO, RBAC, integrations

| Flow reference | Use Cases | Tiers impacted |
| --- | --- | --- |
| Configure SSO/SAML integration | UC-3.6 | 3 |
| Configure RBAC; review org audit logs | UC-3.7, UC-3.4 | 3 |
| Configure integration channels | UC-3.8 | 3 |

### Engineering Leader — Compliance view, audit reports

| Flow reference | Use Cases | Tiers impacted |
| --- | --- | --- |
| Monitor cost and compliance at a glance | UC-3.2 | 3 |
| Generate audit-ready reports; review governance audit trail | UC-3.3, UC-3.4 | 3 |

---

## System Use Cases (Tier 0 — SYS-1–SYS-12)

System use cases are part of **Tier 0** (platform foundation). They are infrastructure and bootstrap prerequisites. Spec: [01-platform/use-cases-system.md](../../01-platform/use-cases-system.md) and [tier0.md](../use-cases/tier0.md).

| ID | Use Case | Actor | Tiers impacted |
| --- | --- | --- | --- |
| SYS-1 | Bootstrap Superadmin account | System / DevOps | 0 |
| SYS-2 | Initialize database schema & indexes | System | 0 |
| SYS-3 | Seed RBAC roles & permissions | System | 0 |
| SYS-4 | Seed global model registry | System / Superadmin | 0 |
| SYS-5 | Provision organization (tenant) | Superadmin | 0 |
| SYS-6 | Create team | Org Admin | 0 |
| SYS-7 | Invite & onboard user | Org Admin / Team Admin | 0 |
| SYS-8 | Create project | AI/ML Engineer / Team Admin / Org Admin | 0 |
| SYS-9 | Configure system settings & feature flags | Superadmin | 0 |
| SYS-10 | Set up billing & subscription tiers | Superadmin | 0 |
| SYS-11 | Provision API keys | Superadmin / Org Admin | 0 |
| SYS-12 | Initialize audit log infrastructure | System | 0 |

**Note:** SYS-5 (Provision organization) is the system-level implementation of tenant creation; UC-0.1 is the application-level use case for the same capability. SYS-6 and SYS-7 underpin UC-1.1 and UC-1.10; SYS-8 underpins project-scoped Tier 1 features.

---

## Coverage Summary

| Tier 0 Use Case | Mapped in Flow(s) |
| --- | --- |
| UC-0.1 | F-1 (Superadmin) |
| UC-0.2 | F-3 (Superadmin) |
| UC-0.3 | F-4 (Superadmin) |
| UC-0.4 | F-5 (Superadmin) |
| UC-0.5 | F-2 (Superadmin) |

| Tier 1 Use Case | Mapped in Flow(s) |
| --- | --- |
| UC-1.1 | F-6 (Org Admin) |
| UC-1.2 | F-9 (AI/ML Engineer) |
| UC-1.3 | F-10 (AI/ML Engineer) |
| UC-1.4 | F-11 (AI/ML Engineer) |
| UC-1.5 | F-8 (Engineering Leader), F-12 (AI/ML Engineer), F-17 (Platform Lead), F-18 (Finance User) |
| UC-1.6 | F-13 (AI/ML Engineer) |
| UC-1.7 | F-14 (AI/ML Engineer) |
| UC-1.8 | F-8 (Engineering Leader), F-15 (AI/ML Engineer), F-17 (Platform Lead), F-18 (Finance User) |
| UC-1.9 | F-8 (Engineering Leader), F-16 (AI/ML Engineer), F-17 (Platform Lead) |
| UC-1.10 | F-7 (Org Admin) |

| Tier 2 — Purchase (UC-P.x) | Mapped in Flow(s) |
| --- | --- |
| UC-P.1 | F-19 (Org Admin) |
| UC-P.2 | F-19 (Org Admin), F-21 (AI/ML Engineer) |
| UC-P.3 | F-19 (Org Admin) |
| UC-P.4 | F-20 (Org Admin) |
| UC-P.5 | F-19 (Org Admin) |

| Tier 2 Use Case | Mapped in Traceability Matrix / Flow docs |
| --- | --- |
| UC-2.1 | Finance User, Engineering Leader (finance-user, engineering-leader flows) |
| UC-2.2 | Finance User, AI/ML Engineer |
| UC-2.3 | Platform Lead (platform-lead flows) |
| UC-2.4 | Platform Lead |
| UC-2.5 | AI/ML Engineer, Finance User, Platform Lead |
| UC-2.6 | Finance User |
| UC-2.7 | Platform Lead, AI/ML Engineer |

| Tier 3 Use Case | Mapped in Traceability Matrix / Flow docs |
| --- | --- |
| UC-3.1 | Platform Lead (platform-lead, org-admin flows) |
| UC-3.2 | Platform Lead, Engineering Leader |
| UC-3.3 | Engineering Leader, Platform Lead |
| UC-3.4 | Engineering Leader, Platform Lead, Org Admin |
| UC-3.5 | Platform Lead |
| UC-3.6 | Org Admin |
| UC-3.7 | Org Admin, Platform Lead |
| UC-3.8 | Platform Lead, Org Admin |

| Tier 0 — System (SYS-1–SYS-12) | Actor(s) |
| --- | --- |
| SYS-1 | System / DevOps |
| SYS-2 | System |
| SYS-3 | System |
| SYS-4 | System / Superadmin |
| SYS-5 | Superadmin |
| SYS-6 | Org Admin |
| SYS-7 | Org Admin / Team Admin |
| SYS-8 | AI/ML Engineer / Team Admin / Org Admin |
| SYS-9 | Superadmin |
| SYS-10 | Superadmin |
| SYS-11 | Superadmin / Org Admin |
| SYS-12 | System |

All use cases are part of **tiered releases**. All personas from [personas.md](../personas.md) are covered across Tier 0, Tier 1, Tier 2, and Tier 3. Tier 0 includes UC-0.1–UC-0.5 and SYS-1–SYS-12; Tier 2 includes UC-2.1–UC-2.7 and UC-P.1–UC-P.5. Team flows (create team, invite, accept/reject, remove) are covered under UC-1.1, UC-1.10, SYS-6, and SYS-7; see org-admin and aiml-engineer user-flow files.
