# Persona → Goal → Flow → Use Case Mapping (All Tiers — Tiered Releases)

**Scope:** This document maps **all** use cases as **tiered releases**: **Tier 0** (platform foundation + **system use cases SYS-1–SYS-12**), **Tier 1** (MVP), **Tier 2** (Platform/FinOps + **purchase/upgrade UC-P.1–UC-P.5**), and **Tier 3** (Enterprise governance). Every use case appears in at least one flow and is traceable by persona or actor.

**Alignment:** [PRD](../../00_-requirements/product-requirements-document.md) (pains **P1–P5**, tiers), canonical use cases in [../use-cases/README.md](../use-cases/README.md). **UC-1.7** implementation: [05-eval-pipeline.md](../../02-architecture/05-eval-pipeline.md) (async run, **202** + **`runId`**, Execution Plane callbacks).

**Note:** Superadmin flows **Assume role / Impersonate** (5.1, 5.2), **View tenant audit data** (6.1), and **Manage system-level users** (7.1) in [superadmin-user-flows.md](./details/superadmin-user-flows.md) are documented there but have no dedicated use case IDs in the canonical index; they are operational support flows.

---

## Table of Contents

- [Traceability Matrix](#traceability-matrix)
- [Persona: Superadmin](#persona-superadmin)
  - [Goal G-1: Ensure every customer has a healthy, correctly configured tenant](#goal-g-1-ensure-every-customer-has-a-healthy-correctly-configured-tenant)
    - [Flow F-1: Provision new customer organization](#flow-f-1-provision-new-customer-organization)
    - [Flow F-2: Manage tenant from detail page](#flow-f-2-manage-tenant-from-detail-page)
  - [Goal G-2: Keep global model registry current](#goal-g-2-keep-global-model-registry-current)
    - [Flow F-3: Manage global model registry](#flow-f-3-manage-global-model-registry)
  - [Goal G-3: Ensure platform operates reliably for all customers](#goal-g-3-ensure-platform-operates-reliably-for-all-customers)
    - [Flow F-4: Monitor platform health](#flow-f-4-monitor-platform-health)
  - [Goal G-4: Manage subscriptions and billing across all organizations](#goal-g-4-manage-subscriptions-and-billing-across-all-organizations)
    - [Flow F-5: Manage billing and subscriptions](#flow-f-5-manage-billing-and-subscriptions)
- [Persona: Org Admin](#persona-org-admin)
  - [Goal G-5: Fully onboard organization and enforce access](#goal-g-5-fully-onboard-organization-and-enforce-access)
    - [Flow F-6: Onboard organization and invite team](#flow-f-6-onboard-organization-and-invite-team)
  - [Goal G-6: Control who has access to the organization and what they can do](#goal-g-6-control-who-has-access-to-the-organization-and-what-they-can-do)
    - [Flow F-7: Manage organization users and roles](#flow-f-7-manage-organization-users-and-roles)
- [Persona: Engineering Leader](#persona-engineering-leader)
  - [Goal G-7: Understand health, cost, and compliance of all AI deployments in minutes](#goal-g-7-understand-health-cost-and-compliance-of-all-ai-deployments-in-minutes)
    - [Flow F-8: Review executive dashboard, approve recommendations, export reports](#flow-f-8-review-executive-dashboard-approve-recommendations-export-reports)
- [Persona: AI/ML Engineer](#persona-aiml-engineer)
  - [Goal G-8: Evaluate new models against production workload in under 10 minutes](#goal-g-8-evaluate-new-models-against-production-workload-in-under-10-minutes)
    - [Flow F-9: Browse and filter model registry](#flow-f-9-browse-and-filter-model-registry)
    - [Flow F-10: Create and manage presets](#flow-f-10-create-and-manage-presets)
    - [Flow F-11: Run multi-dimensional model analysis](#flow-f-11-run-multi-dimensional-model-analysis)
    - [Flow F-12: Get three-tier recommendations](#flow-f-12-get-three-tier-recommendations)
    - [Flow F-13: Upload and manage golden datasets](#flow-f-13-upload-and-manage-golden-datasets)
    - [Flow F-14: Run custom evaluation against golden dataset](#flow-f-14-run-custom-evaluation-against-golden-dataset)
    - [Flow F-15: Share and export evaluation results](#flow-f-15-share-and-export-evaluation-results)
    - [Flow F-16: View decision history](#flow-f-16-view-decision-history)
- [Persona: Platform Lead](#persona-platform-lead)
  - [Goal G-9: Monitor compliance and evaluation outcomes across the organization](#goal-g-9-monitor-compliance-and-evaluation-outcomes-across-the-organization)
    - [Flow F-17: Review recommendations and decision history](#flow-f-17-review-recommendations-and-decision-history)
- [Persona: Finance User](#persona-finance-user)
  - [Goal G-10: Forecast AI spend and document cost reduction](#goal-g-10-forecast-ai-spend-and-document-cost-reduction)
    - [Flow F-18: Review budget recommendations and export reports](#flow-f-18-review-budget-recommendations-and-export-reports)
- [Purchase and Upgrade (Tier 2)](#purchase-and-upgrade-tier-2)
  - [Flow F-19: Upgrade to paid account and manage subscription](#flow-f-19-upgrade-to-paid-account-and-manage-subscription)
  - [Flow F-20: Subscribe to or cancel drift tracking add-on](#flow-f-20-subscribe-to-or-cancel-drift-tracking-add-on)
  - [Flow F-21: View credit balance and use credits for evaluations](#flow-f-21-view-credit-balance-and-use-credits-for-evaluations)
- [Tier 2: Platform / FinOps](#tier-2-platform--finops)
- [Tier 3: Enterprise Governance](#tier-3-enterprise-governance)
- [System Use Cases (Tier 0 — SYS-1–SYS-12)](#system-use-cases-tier-0--sys-1sys-12)
- [Coverage Summary](#coverage-summary)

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
| AI/ML Engineer | Produce application-specific performance reports | Run custom evaluation against golden dataset | UC-1.7 | 1 | Evaluations, Eval orchestrator, Execution Plane (async) |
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
| Superadmin | Create tenant with Org Admin (logical data isolation) | Provision organization (tenant) | SYS-5 | 0 | Organization, Admin |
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

**Description:** Provision and manage customer organizations so each has **logical isolation** (`organizationId` on shared infrastructure), correct settings, and a designated Org Admin who can begin setup.

---

#### Flow F-1: Provision new customer organization

**Trigger:** New customer signed up or approved for onboarding.

**User Steps:**

1. Superadmin navigates to tenant management.
2. Creates a new organization with name, billing tier, and usage limits.
3. System provisions the tenant on the **shared** platform datastore (org record, billing defaults, default team); **not** a separate physical database per customer unless a future deployment model requires it.
4. System generates an invite link for the Org Admin.
5. Superadmin sends invite to the customer's designated Org Admin.

**Flow diagram:**

```mermaid
flowchart TD
  f1_start["Trigger: New customer approved for onboarding"]
  f1_step1["1. Open tenant management"]
  f1_step2["2. Create organization with tier and limits"]
  f1_step3["3. Provision tenant (logical isolation on shared infra)"]
  f1_step4["4. Generate Org Admin invite link"]
  f1_step5["5. Send invite to Org Admin"]
  f1_end["Tenant created and Org Admin invited"]

  f1_start --> f1_step1 --> f1_step2 --> f1_step3 --> f1_step4 --> f1_step5 --> f1_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f2_start["Trigger: Tenant change needed"]
  f2_step1["1. Open tenant detail page"]
  f2_step2["2. Review tenant information"]
  f2_step3["3. Edit, activate, suspend, or add credits"]
  f2_step4["4. Save and record changes to audit log"]
  f2_end["Tenant state updated"]

  f2_start --> f2_step1 --> f2_step2 --> f2_step3 --> f2_step4 --> f2_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f3_start["Trigger: Model or metadata update needed"]
  f3_step1["1. Add or edit provider/model entry"]
  f3_step2["2. Update pricing and capability metadata"]
  f3_step3["3. Configure refresh schedule"]
  f3_step4["4. Publish registry changes"]
  f3_end["Global model registry updated for all orgs"]

  f3_start --> f3_step1 --> f3_step2 --> f3_step3 --> f3_step4 --> f3_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f4_start["Trigger: Routine check or alert"]
  f4_step1["1. Open system health dashboard"]
  f4_step2["2. Spot anomalies in errors or latency"]
  f4_step3["3. Drill into affected tenant or service"]
  f4_step4["4. Take corrective action"]
  f4_end["Platform health issue mitigated"]

  f4_start --> f4_step1 --> f4_step2 --> f4_step3 --> f4_step4 --> f4_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f5_start["Trigger: Billing or subscription change needed"]
  f5_step1["1. Open org billing dashboard"]
  f5_step2["2. Review usage vs tier limits"]
  f5_step3["3. Adjust subscription tier if required"]
  f5_step4["4. Resolve disputes or overages"]
  f5_end["Billing and subscription state updated"]

  f5_start --> f5_step1 --> f5_step2 --> f5_step3 --> f5_step4 --> f5_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f6_start["Trigger: Org Admin invited or self-registered"]
  f6_step1["1. Complete organization profile"]
  f6_step2["2. Configure basic org settings"]
  f6_step3["3. Create teams"]
  f6_step4["4. Invite users with roles"]
  f6_step5["5. Users accept invites and join"]
  f6_end["Organization and team are onboarded"]

  f6_start --> f6_step1 --> f6_step2 --> f6_step3 --> f6_step4 --> f6_step5 --> f6_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f7_start["Trigger: User access change needed"]
  f7_step1["1. Open user management"]
  f7_step2["2. Invite user and assign role"]
  f7_step3["3. Assign teams for the user"]
  f7_step4["4. User accepts invite"]
  f7_step5["5. Adjust roles or deactivate as needed"]
  f7_end["Org user access updated"]

  f7_start --> f7_step1 --> f7_step2 --> f7_step3 --> f7_step4 --> f7_step5 --> f7_end
```

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–5 | UC-1.10 | Manage Organization Users and Roles | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** — (not specified for UC-1.10)

**Services:** User Management, RBAC

**Team flows (covered by UC-1.1 and UC-1.10):** Create team, Invite to team, Accept/Reject invitation, Remove from team are described in [org-admin-user-flows.md](./details/org-admin-user-flows.md) (Flows 3.1–3.5) and [aiml-engineer-user-flows.md](./details/aiml-engineer-user-flows.md) (Flows 6.1–6.5). They are not separate use case IDs; onboarding and user/role management subsume these flows.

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

**Flow diagram:**

```mermaid
flowchart TD
  f8_start["Trigger: Executive review or new recommendations"]
  f8_step1["1. Open Executive Dashboard"]
  f8_step2["2. Review three-tier recommendations"]
  f8_step3["3. Approve or override recommendation"]
  f8_step4["4. Open shared evaluation report"]
  f8_step5["5. Export report for stakeholders"]
  f8_step6["6. Review decision history and rationale"]
  f8_end["Leadership decisions reviewed and documented"]

  f8_start --> f8_step1 --> f8_step2 --> f8_step3 --> f8_step4 --> f8_step5 --> f8_step6 --> f8_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f9_start["Trigger: Need to explore available models"]
  f9_step1["1. Open model registry"]
  f9_step2["2. Browse model metadata"]
  f9_step3["3. Apply filters on provider, price, context, benchmarks"]
  f9_step4["4. Sort by price, performance, or latency"]
  f9_step5["5. View detailed model profile"]
  f9_end["Candidate models identified"]

  f9_start --> f9_step1 --> f9_step2 --> f9_step3 --> f9_step4 --> f9_step5 --> f9_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f10_start["Trigger: New initiative or reusable profile needed"]
  f10_step1["1. Create preset with descriptive name"]
  f10_step2["2. Define performance, cost, and compliance requirements"]
  f10_step3["3. Save preset to workspace"]
  f10_step4["4. Get ranked model recommendations"]
  f10_step5["5. Share or promote preset as template"]
  f10_end["Reusable preset available for team"]

  f10_start --> f10_step1 --> f10_step2 --> f10_step3 --> f10_step4 --> f10_step5 --> f10_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f11_start["Trigger: Need multi-dimensional comparison"]
  f11_step1["1. Select preset or candidate models"]
  f11_step2["2. Generate comparison across metrics"]
  f11_step3["3. Review tables and charts"]
  f11_step4["4. Drill into detailed breakdowns"]
  f11_step5["5. Filter or re-rank by priority metric"]
  f11_end["Comparison used to narrow choices"]

  f11_start --> f11_step1 --> f11_step2 --> f11_step3 --> f11_step4 --> f11_step5 --> f11_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f12_start["Trigger: Need structured trade-off options"]
  f12_step1["1. Generate Performance, Budget, Balanced options"]
  f12_step2["2. Review cost, performance, compliance, latency, rationale"]
  f12_step3["3. Select option or share for approval"]
  f12_step4["4. Save chosen recommendation to decision history"]
  f12_end["Recommendation chosen and recorded"]

  f12_start --> f12_step1 --> f12_step2 --> f12_step3 --> f12_step4 --> f12_end
```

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
2. **Either** uploads sample documents (input prompts, expected outputs, evaluation criteria) **or** **imports from the platform sample catalog** into the team workspace (copy; does not mutate the global catalog).
3. System validates format and displays summary (row count, stats).
4. Engineer versions the dataset (e.g., v1.0).
5. Dataset is available for all team evaluations.

**Flow diagram:**

```mermaid
flowchart TD
  f13_start["Trigger: Need domain-specific test data"]
  f13_step1["1. Create golden dataset with name and description"]
  f13_step2["2a. Upload samples — or — 2b. Import from sample catalog"]
  f13_step3["3. Validate dataset and review summary"]
  f13_step4["4. Version the dataset"]
  f13_step5["5. Make dataset available for team evaluations"]
  f13_end["Golden dataset ready for use"]

  f13_start --> f13_step1 --> f13_step2 --> f13_step3 --> f13_step4 --> f13_step5 --> f13_end
```

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–5 | UC-1.6 | Upload and Manage Golden Datasets | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P2

**Services:** Golden Datasets

---

#### Flow F-14: Run custom evaluation against golden dataset

**Trigger:** Golden dataset and model selection (preset or manual) are ready; org has credits/quota if required; **Execution Plane** reachable (or mock in dev).

**User Steps:**

1. Engineer selects models to evaluate (from preset or manual selection).
2. Selects the golden dataset **version**.
3. Configures evaluation parameters: metrics, runs per sample, inference settings.
4. Initiates the evaluation run. **API accepts with 202** and a **`runId`**; status **`queued`**.
5. **Control Plane** enqueues work (**BullMQ**); **worker** dispatches **`EvalRunRequest`** to **Execution Plane**; UI shows **`running`** and **progress** (and optional **live trace** via SSE when implemented).
6. Execution Plane completes; **callbacks** persist final **`EvaluationResult`** (and optional traces). Report: per-sample scores, aggregate metrics, model comparison, failure analysis, **three-tier recommendations** when present.

**Flow diagram:**

```mermaid
flowchart TD
  f14_start["Trigger: Models and golden dataset ready"]
  f14_step1["1. Select models to evaluate"]
  f14_step2["2. Select golden dataset version"]
  f14_step3["3. Configure evaluation parameters"]
  f14_step4["4. Start run → 202 + runId; status queued"]
  f14_step5["5. Worker → Execution Plane; UI running + progress"]
  f14_step6["6. Callbacks persist result; report ready"]
  f14_end["Evaluation results available for review"]

  f14_start --> f14_step1 --> f14_step2 --> f14_step3 --> f14_step4 --> f14_step5 --> f14_step6 --> f14_end
```

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–6 | UC-1.7 | Run Custom Evaluation Against Golden Dataset | 1 |

**Tiers impacted:** 1

**Problems Addressed (if defined in Tier 1):** P2, P1

**Services:** Evaluations, Eval orchestrator, cross-service contracts; **Execution Plane** (separate service). Detail: [05-eval-pipeline.md](../../02-architecture/05-eval-pipeline.md).

---

#### Flow F-15: Share and export evaluation results

**Trigger:** Evaluation completed; need to share with team or stakeholders.

**User Steps:**

1. Engineer opens a completed evaluation report.
2. Shares within the platform (specific users, teams, or org).
3. Exports as PDF or CSV for external stakeholders.
4. Engineering Leader (or other stakeholder) receives notification, reviews three-tier recommendations, approves or requests changes.

**Flow diagram:**

```mermaid
flowchart TD
  f15_start["Trigger: Evaluation completed and needs sharing"]
  f15_step1["1. Open completed evaluation report"]
  f15_step2["2. Share report with users, teams, or org"]
  f15_step3["3. Export report for external stakeholders"]
  f15_step4["4. Stakeholders review and approve or request changes"]
  f15_end["Evaluation outcomes communicated to stakeholders"]

  f15_start --> f15_step1 --> f15_step2 --> f15_step3 --> f15_step4 --> f15_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f16_start["Trigger: Need to review past decisions"]
  f16_step1["1. Open team or org decision history"]
  f16_step2["2. Browse decision log with context"]
  f16_step3["3. Search by date, project, model, or person"]
  f16_step4["4. Open decision to view full report"]
  f16_end["Past decisions and rationale understood"]

  f16_start --> f16_step1 --> f16_step2 --> f16_step3 --> f16_step4 --> f16_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f17_start["Trigger: Org-wide evaluation review"]
  f17_step1["1. Open shared reports and recommendations"]
  f17_step2["2. Review decision history across teams"]
  f17_step3["3. Search by date, project, or team for compliance view"]
  f17_end["Org-level evaluation posture reviewed"]

  f17_start --> f17_step1 --> f17_step2 --> f17_step3 --> f17_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f18_start["Trigger: Need budget view or financial report"]
  f18_step1["1. Open cost and report views"]
  f18_step2["2. Review budget-focused recommendations"]
  f18_step3["3. Open shared evaluations with cost and TCO data"]
  f18_step4["4. Export reports for CFO and planning"]
  f18_end["Financial stakeholders receive AI cost insights"]

  f18_start --> f18_step1 --> f18_step2 --> f18_step3 --> f18_step4 --> f18_end
```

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

Purchase use cases (UC-P.1–UC-P.5) are part of **Tier 2**. Primary actors: **Org Admin** (billing owner), **AI/ML Engineer** (credit consumption). Flows are in [purchase-and-upgrade-user-flows.md](./details/purchase-and-upgrade-user-flows.md); use cases in [tier2.md](../use-cases/tier2.md).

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

**Flow diagram:**

```mermaid
flowchart TD
  f19_start["Trigger: Need to change plan or billing"]
  f19_step1["1. Open Billing / Subscription page"]
  f19_step2["2. Upgrade from free or change tier"]
  f19_step3["3. View and consume evaluation credits"]
  f19_step4["4. Purchase or top up credits"]
  f19_step5["5. Manage payment methods and invoices"]
  f19_step6["6. Cancel or downgrade subscription"]
  f19_end["Subscription and credits configured"]

  f19_start --> f19_step1 --> f19_step2 --> f19_step3 --> f19_step4 --> f19_step5 --> f19_step6 --> f19_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f20_start["Trigger: Want to change drift tracking add-on"]
  f20_step1["1. Open Billing add-ons"]
  f20_step2["2. Enable drift tracking and confirm"]
  f20_step3["3. Or cancel drift tracking at period end"]
  f20_end["Drift tracking add-on state updated"]

  f20_start --> f20_step1 --> f20_step2 --> f20_step3 --> f20_end
```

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

**Flow diagram:**

```mermaid
flowchart TD
  f21_start["Trigger: Engineer plans evaluation with credits"]
  f21_step1["1. Check credit balance"]
  f21_step2["2. Review estimated credit cost and confirm run"]
  f21_step3["3. Deduct credits and update history"]
  f21_end["Credits consumed and tracked"]

  f21_start --> f21_step1 --> f21_step2 --> f21_step3 --> f21_end
```

**Mapped Use Cases:**

| Step | Use Case ID | Use Case Name | Tier |
| ---- | ----------- | ------------- | ---- |
| 1–3 | UC-P.2 | View and Use Evaluation Credits | 2 |

**Tiers impacted:** 2

**Services:** Billing

---

## Tier 2: Platform / FinOps

Tier 2 use cases are documented in [finance-user-user-flows.md](./details/finance-user-user-flows.md), [platform-lead-user-flows.md](./details/platform-lead-user-flows.md), [engineering-leader-user-flows.md](./details/engineering-leader-user-flows.md), and [aiml-engineer-user-flows.md](./details/aiml-engineer-user-flows.md). Spec: [tier2.md](../use-cases/tier2.md).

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

Tier 3 use cases are documented in [platform-lead-user-flows.md](./details/platform-lead-user-flows.md), [org-admin-user-flows.md](./details/org-admin-user-flows.md), and [engineering-leader-user-flows.md](./details/engineering-leader-user-flows.md). Spec: [tier3.md](../use-cases/tier3.md).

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

System use cases are part of **Tier 0** (platform foundation). They are infrastructure and bootstrap prerequisites. Spec: [use-cases-system.md](../use-cases/use-cases-system.md) and [tier0.md](../use-cases/tier0.md).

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
