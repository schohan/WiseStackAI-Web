# WiseStackAI — User Personas

This document defines the user personas for the WiseStackAI platform. Each persona represents a distinct type of user who logs into the application, with specific roles, permissions, workflows, and feature interactions. Personas are grounded in the enterprise problems defined in [problem.md](./problem.md).

---

## Persona Overview

| # | Persona | Role | Access Level | Primary Activity in WiseStackAI |
| --- | --- | --- | --- | --- |
| 1 | **Superadmin** | WiseStackAI Platform Admin | System-wide | Manages tenants, system configuration, and platform health |
| 2 | **Org Admin** | Organization Administrator | Organization-wide | Manages org users, billing, policies, and org-level settings |
| 3 | **Engineering Leader** | CTO / VP of Engineering | Organization (read-heavy) | Reviews dashboards, approves recommendations, exports reports |
| 4 | **AI/ML Engineer** | AI/ML Engineer / Data Scientist | Team / Project | Runs evaluations, creates presets, uploads golden datasets |
| 5 | **Platform Lead** | Platform / Infra Team Lead | Organization-wide | Configures guardrails, compliance policies, and drift monitoring |
| 6 | **Finance User** | Finance / Procurement / FinOps | Organization (read-heavy) | Views TCO dashboards, cost analytics, and spend forecasts |

---

## Persona 1: Superadmin

**Role:** WiseStackAI Platform Administrator

**Description:** The Superadmin is an internal WiseStackAI team member who manages the platform itself. They are responsible for system health, tenant provisioning, global configuration, and ensuring the platform operates reliably for all customer organizations. This persona does not belong to any customer organization — they operate at the system level.

### Responsibilities

- Provision and manage customer organizations (tenants).
- Configure global platform settings (feature flags, system defaults, rate limits).
- Monitor platform health, uptime, and system-level performance metrics.
- Operate **Platform Ops** — inspect and cancel cross-tenant eval runs, golden synthesis jobs, live execution-plane queues, and registry refresh jobs.
- Manage the global model registry — add new providers, update model metadata, refresh pricing and benchmark data.
- Handle escalated support issues that require system-level access.
- Manage platform-wide compliance configurations (e.g., supported regulatory frameworks).
- Oversee billing and subscription management across all organizations.
- Manage system-level API keys and integrations.

### Access Level

- **Full system access.** Can access all organizations, all data, and all configuration.
- **Cannot** act as an org user (e.g., cannot run evaluations on behalf of a customer) without explicit impersonation/support access.

### Key Platform Features

| Feature | How Superadmin Uses It |
| --- | --- |
| Tenant Management | Create, suspend, or deactivate customer organizations |
| Global Model Registry | Add/update providers, models, pricing, benchmarks, and compliance metadata |
| System Configuration | Feature flags, rate limits, default settings, maintenance windows |
| Platform Monitoring | System health dashboards, error rates, API latency, uptime |
| Platform Ops | `/app/admin/ops`: eval runs, synthesis jobs, execution-plane queue, registry refresh |
| Billing Administration | View and manage subscription tiers, usage, and invoicing across all orgs |
| Support Tools | Impersonation (with audit trail), escalation queues, org diagnostics |

### Success Metric

> "Every customer organization has a healthy, correctly configured tenant, and the global model registry is always current."

---

## Persona 2: Org Admin

**Role:** Organization Administrator

**Description:** The Org Admin is the designated administrator for their organization within WiseStackAI. They are typically a senior technical leader, platform team lead, or IT operations manager who is responsible for onboarding their team, managing access, setting organizational policies, and controlling billing. They are the bridge between WiseStackAI and their enterprise.

### Responsibilities

- Manage users within the organization — invite, remove, assign roles.
- Configure organization-level settings (default presets, compliance requirements, budget thresholds).
- Set and enforce organizational policies (approved provider lists, compliance filters, cost guardrails).
- Manage the organization's subscription, billing, and usage limits.
- Configure SSO/SAML integration for the organization.
- Define team structures and project access controls.
- Review organization-wide activity logs and audit trails.
- Manage organization-level API keys and webhook integrations.

### Access Level

- **Full access within their organization.** Can see all teams, projects, evaluations, and reports.
- **Cannot** access other organizations or system-level platform settings.
- **Can** delegate admin responsibilities to other users within the org.

### Context

The Org Admin addresses the problem of **fragmented tooling and tribal knowledge** (Problem #5 from problem.md). By centralizing user management, policies, and audit trails in one platform, they replace the spreadsheets, Slack threads, and meeting notes that currently hold AI infrastructure decisions.

### Key Platform Features

| Feature | How Org Admin Uses It |
| --- | --- |
| User Management | Invite users, assign roles (Engineer, Platform Lead, Finance, Viewer), deactivate accounts |
| Policy Configuration | Set approved provider lists, compliance requirements, budget caps as org defaults |
| Billing & Usage | View subscription tier, monitor usage against limits, manage payment methods |
| SSO/SAML Setup | Configure identity provider integration for the organization |
| Audit Logs | Review all user activity, decision histories, and configuration changes across the org |
| Team & Project Structure | Create teams, assign project access, manage cross-team visibility |
| API Key Management | Generate, rotate, and revoke organization-level API keys |
| Integration Settings | Configure webhooks, Slack notifications, Jira integrations for the org |

### Success Metric

> "My organization is fully onboarded, every team member has the right access level, and our compliance and budget policies are enforced automatically."

---

## Persona 3: Engineering Leader

**Role:** CTO, VP of Engineering, Head of AI/ML

**Description:** The Engineering Leader uses WiseStackAI as a strategic decision-support tool. They do not run evaluations themselves — they consume dashboards, review recommendations, approve high-stakes decisions, and export reports for board-level and regulatory review. They are the persona most affected by **decision complexity at scale** (Problem #1) and the need for **defensible decisions with clear ROI**.

### In-App Workflows

1. **Review the Executive Dashboard** — See a summary of all active AI initiatives, current model selections, cost trends, and compliance status across the organization.
2. **Approve or override recommendations** — When the platform surfaces a three-tier recommendation (Performance, Budget, Balanced), the Engineering Leader reviews trade-offs and approves the path forward.
3. **Export audit-ready reports** — Generate shareable reports that document the decision rationale, compliance status, and projected cost impact for board presentations and regulatory filings.
4. **Monitor drift alerts** — Receive and triage proactive alerts when the landscape changes (new models, pricing shifts, compliance term updates) that affect active deployments.
5. **Set strategic priorities** — Define which evaluation dimensions matter most for the organization (e.g., weighting compliance over latency for regulated workloads).

### Pain Points Addressed

| Enterprise Problem (from problem.md) | How WiseStackAI Solves It for This Persona |
| --- | --- |
| Decision complexity at scale (40-80 hrs per initiative) | Executive Dashboard reduces research to minutes of structured review |
| Fragmented tooling and tribal knowledge | One system of record with full audit trail across teams |
| Compliance and governance risk | Compliance status visible at a glance; audit-ready reports exportable |
| Cost leakage (3-5x overspend) | Three-tier recommendations surface cost-optimized alternatives |

### Key Platform Features

- Executive Dashboard (read-only overview of all org activity)
- Three-Tier Recommendations (review and approve)
- Audit-Ready Reports (generate and export)
- Drift Alerts (receive and triage)
- Decision History (searchable log of all past decisions and rationale)

### Access Level

- **Organization-wide read access** across all teams and projects.
- **Approval authority** for high-stakes recommendations.
- **Cannot** create or modify presets, run evaluations, or change compliance policies (delegates to Platform Lead and AI/ML Engineers).

### Success Metric

> "I can open WiseStackAI and in five minutes understand the health, cost, and compliance status of every AI deployment in my organization."

---

## Persona 4: AI/ML Engineer

**Role:** AI/ML Engineer, Senior Data Scientist, Applied ML Engineer

**Description:** The AI/ML Engineer is the primary hands-on user of WiseStackAI. They interact with the platform daily to evaluate models, run benchmarks against golden datasets, create and manage presets, and investigate production issues. This persona is most affected by the **re-evaluation burden** (Problem #2) and the **trial-and-error approach** that wastes development time.

### In-App Workflows

1. **Create and manage presets** — Define provider preferences, model requirements, SLA thresholds, and budget constraints. WiseStackAI matches these against the full market and returns the best combinations.
2. **Upload and manage golden datasets** — Upload labeled test sets, copy a sample catalog, or **synthesize draft goldens** from documents or pasted context. These become the ground truth for evaluations, replacing generic benchmarks like MMLU.
3. **Run custom evaluations** — Execute evaluations against golden datasets to produce application-specific reports. Compare models side-by-side across performance, cost, compliance, and latency dimensions.
4. **Analyze multi-dimensional results** — Review scored recommendations across all dimensions. Drill into specific metrics (HumanEval, MMLU, domain benchmarks, P50/P95/P99 latency by region).
5. **Investigate with trace view** — When a model underperforms, use the integrated trace view to identify root causes (hallucinations, tool-call failures, retrieval gaps).
6. **Cross-model benchmarking** — Compare 100+ models against the organization's actual workload rather than relying on public benchmarks.
7. **Act on drift alerts** — Receive notifications when a model's performance regresses or a better alternative appears, and re-evaluate accordingly.

### Pain Points Addressed

| Enterprise Problem (from problem.md) | How WiseStackAI Solves It for This Persona |
| --- | --- |
| Re-evaluation burden | Presets + golden datasets enable re-evaluation in minutes, not days |
| Decision complexity at scale | Multi-dimensional analysis replaces manual comparison across 100+ models |
| Fragmented tooling | One platform replaces LangSmith + Helm + spreadsheets + internal scripts |
| Cost leakage | Side-by-side cost comparison prevents overpaying for unnecessary performance |

### Key Platform Features

- Presets & Intelligent Matching (create, edit, share)
- Golden Dataset Management (upload, version, label)
- Custom Evaluation Runner (execute, compare, export)
- Multi-Dimensional Analysis (interactive, drill-down)
- Integrated Trace View (root-cause debugging)
- Cross-Model Benchmarking (100+ models against actual workload)
- Continuous Model Registry (browse, filter, track changes)
- Drift Alerts (receive and act on)

### Access Level

- **Team or project-scoped access.** Can see and edit only their own team's presets, datasets, and evaluations.
- **Can** share results and reports with other teams (subject to org policy).
- **Cannot** modify org-wide policies, compliance configurations, or billing.

### Success Metric

> "I can evaluate any new model against my production workload in under 10 minutes, and I never ship a model without data-backed confidence."

---

## Persona 5: Platform Lead

**Role:** Platform Engineering Lead, Infrastructure Team Lead, MLOps Lead

**Description:** The Platform Lead uses WiseStackAI to enforce governance, compliance, and cost guardrails across all AI initiatives in the organization. They configure the policies that other users operate within — approved model lists, compliance filters, budget caps, and drift monitoring rules. This persona directly addresses **compliance and governance risk** (Problem #3) and **cost leakage** (Problem #4).

### In-App Workflows

1. **Configure compliance policies** — Set organization-wide compliance requirements (HIPAA, GDPR, SOC2, data residency). WiseStackAI automatically filters non-compliant options before any team runs an evaluation.
2. **Define cost guardrails** — Set budget caps and routing rules (e.g., "Budget-first for non-critical workloads, Performance-first for customer-facing agents"). These guardrails are enforced across all teams.
3. **Manage the model registry** — Curate the organization's approved model list. Mark models as approved, restricted, or blocked based on compliance, cost, and performance criteria.
4. **Set up drift monitoring** — Configure real-time alerts for model drift, data drift, semantic drift, and economic drift. Define thresholds and escalation paths.
5. **Review compliance dashboards** — Monitor the compliance posture of all active deployments. Identify compliance leakage before it becomes a regulatory issue.
6. **Configure integrations** — Set up OpenTelemetry (OTel) pipelines to existing Datadog, Grafana, or SIEM stacks. Configure Slack, Jira, and webhook alerts for the organization.
7. **Manage role-based access** — Define which teams can access which features, and set approval workflows for high-risk deployments.

### Pain Points Addressed

| Enterprise Problem (from problem.md) | How WiseStackAI Solves It for This Persona |
| --- | --- |
| Compliance and governance risk | Automated compliance filtering eliminates 60-80% of non-compliant options |
| Cost leakage (3-5x overspend) | Org-wide cost guardrails prevent teams from defaulting to expensive models |
| Fragmented tooling and tribal knowledge | Centralized policy configuration replaces per-team ad-hoc decisions |
| Re-evaluation burden | Drift monitoring triggers re-evaluation automatically, not manually |

### Key Platform Features

- Compliance Policy Configuration (org-wide filters and requirements)
- Cost Guardrails & Budget Caps (per-team and per-project limits)
- Model Registry Management (approve, restrict, block models)
- Drift Monitoring Configuration (thresholds, alert rules, escalation)
- Compliance Dashboards (real-time compliance posture across all deployments)
- Integration Management (OTel, Slack, Jira, webhooks)
- Role-Based Access Control (team permissions, approval workflows)
- Governance Audit Trail (immutable log of all policy changes and decisions)

### Access Level

- **Organization-wide configuration access.** Can set policies that affect all teams.
- **Can** view all evaluations, reports, and audit logs across the org.
- **Cannot** modify billing or subscription settings (delegates to Org Admin).

### Success Metric

> "Every AI deployment in the organization automatically passes compliance and cost checks before it reaches production, and I have a single dashboard to monitor all of them."

---

## Persona 6: Finance User

**Role:** FinOps Lead, Finance Director (Technology), VP of Procurement, IT Financial Analyst

**Description:** The Finance User accesses WiseStackAI primarily for cost visibility, forecasting, and spend optimization. They do not run evaluations or configure policies — they consume financial analytics and use them to control AI infrastructure budgets. This persona is most affected by **cost leakage** (Problem #4) and the inability to forecast or control AI spend.

### In-App Workflows

1. **Review TCO dashboards** — View total cost of ownership across all AI initiatives, broken down by team, project, provider, and model.
2. **Analyze cost optimization opportunities** — Identify where model right-sizing or dynamic routing could reduce spend (e.g., shifting 40% of queries to cheaper models).
3. **Forecast spend** — Use integrated TCO modeling to project annual AI infrastructure costs with confidence.
4. **Review three-tier recommendations** — See the Budget-optimized option alongside Performance and Balanced options, with clear cost trade-offs.
5. **Monitor economic drift alerts** — Receive notifications when new, cheaper models launch that meet the organization's existing requirements.
6. **Export financial reports** — Generate cost reports for CFO review, budget planning, and procurement justification.

### Pain Points Addressed

| Enterprise Problem (from problem.md) | How WiseStackAI Solves It for This Persona |
| --- | --- |
| Cost leakage (3-5x overspend) | TCO dashboards surface hidden costs and overspend |
| Decision complexity at scale | Three-tier recommendations frame trade-offs in financial terms |
| Fragmented tooling | Consolidated cost view replaces multi-provider invoice reconciliation |

### Key Platform Features

- TCO Dashboards (real-time cost visibility by team, project, provider, model)
- Spend Forecasting (annual projections with scenario modeling)
- Cost Optimization Analytics (model right-sizing recommendations)
- Three-Tier Recommendations (budget-focused view)
- Economic Drift Alerts (new cheaper alternatives)
- Financial Report Export (CFO-ready documentation)
- Multilingual Tokenizer Cost Analysis (hidden cost visibility for multinational ops)

### Access Level

- **Organization-wide read access** to cost and financial data.
- **Can** export financial reports and cost analytics.
- **Cannot** run evaluations, modify presets, or change compliance policies.

### Success Metric

> "I can forecast our AI spend to within 10% accuracy, and I've documented a 40-70% cost reduction from model right-sizing."

---

## Access Level Summary

| Persona | System Config | Org Management | Policy Config | Run Evaluations | View Dashboards | Cost/Billing | Audit Logs |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Superadmin** | Full | Full (all orgs) | Read | — | Full (all orgs) | Full (all orgs) | Full (all orgs) |
| **Org Admin** | — | Full (own org) | Full | — | Full (own org) | Full (own org) | Full (own org) |
| **Engineering Leader** | — | — | Read | — | Full (own org) | Read | Read |
| **AI/ML Engineer** | — | — | Read | Full (own team) | Own team | — | Own team |
| **Platform Lead** | — | — | Full | Read | Full (own org) | Read | Full (own org) |
| **Finance User** | — | — | — | — | Cost views only | Read | Read (cost-related) |

**Legend:** Full = create, read, update, delete. Read = view only. — = no access.

---

## Persona Interaction Map

These personas interact within the platform through a natural workflow where policies flow down and insights flow up.

```
┌───────────────────────────────────────────────────────────────┐
│                    WISESTACKAI PLATFORM                        │
├───────────────────────────────────────────────────────────────┤
│                                                               │
│  Superadmin                                                   │
│  (Platform-level)     Provisions orgs, manages global         │
│       │                registry, monitors platform health     │
│       ▼                                                       │
│  Org Admin                                                    │
│  (Org-level)          Onboards users, sets org settings,      │
│       │                manages billing & SSO                  │
│       │                                                       │
│       ├──────────────────┬──────────────────┐                 │
│       ▼                  ▼                  ▼                 │
│  Engineering Leader  Platform Lead     Finance User           │
│  Reviews dashboards  Sets policies     Views cost data        │
│  Approves decisions  Configures        Forecasts spend        │
│  Exports reports     guardrails        Exports reports        │
│       │                  │                                    │
│       │                  │  Policies & guardrails             │
│       │                  ▼  flow down to...                   │
│       │            ┌───────────┐                              │
│       └──────────► │ AI/ML     │                              │
│     Reviews        │ Engineer  │                              │
│     results of     │           │                              │
│                    │ Creates presets, runs evaluations,       │
│                    │ uploads golden datasets, investigates    │
│                    │ traces — all within policy guardrails    │
│                    └───────────┘                              │
│                                                               │
└───────────────────────────────────────────────────────────────┘
```

### Typical Usage Flow

1. **Superadmin** provisions a new customer organization and ensures the global model registry is current.
2. **Org Admin** onboards users, configures SSO, sets billing, and defines team structure.
3. **Platform Lead** configures compliance policies, cost guardrails, and drift monitoring rules.
4. **AI/ML Engineer** creates presets, adds golden datasets (upload, sample catalog, or synthesis), and runs evaluations — all within the guardrails set by the Platform Lead.
5. **Engineering Leader** reviews dashboards, approves high-stakes recommendations, and exports audit-ready reports.
6. **Finance User** monitors spend, reviews cost optimization opportunities, and forecasts annual AI budget.

---

## Persona-to-Feature Mapping

| Feature | Superadmin | Org Admin | Engineering Leader | AI/ML Engineer | Platform Lead | Finance User |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Tenant/Org Management | Manage | Manage | — | — | — | — |
| User & Role Management | System-level | Org-level | — | — | — | — |
| Global Model Registry | Manage | — | — | Browse | Browse | — |
| SSO/SAML Configuration | — | Configure | — | — | — | — |
| Billing & Subscription | System-level | Org-level | — | — | — | View |
| Policy & Guardrails | — | — | View | Operate within | Configure | — |
| Compliance Configuration | — | — | View | Operate within | Configure | — |
| Presets & Intelligent Matching | — | — | View | Create / Edit | Configure defaults | — |
| Golden Dataset Management | — | — | — | Create / Manage | View | — |
| Golden Synthesis | Ops (cross-tenant jobs) | — | — | Create / Review / Commit | — | — |
| Platform Ops | Primary user | — | — | — | — | — |
| Custom Evaluation Runner | — | — | — | Execute | View results | — |
| Multi-Dimensional Analysis | — | — | Review | Use | View | View (cost axis) |
| Three-Tier Recommendations | — | — | Approve | Consume | View | Review (budget) |
| Drift Tracking & Alerts | Platform-level | — | Receive | Receive / Act | Configure | Receive (cost) |
| TCO Dashboards & Forecasting | — | — | View | — | View | Primary user |
| Integrated Trace View | — | — | — | Primary user | View | — |
| Governance Audit Trail | System-level | Org-level | Export | View (own team) | View / Export | View (cost) |
| Report Export | — | — | Export | Export (own) | Export | Export |
| Integration Management (OTel, Slack) | Platform-level | — | — | — | Configure | — |
| API Key Management | System-level | Org-level | — | Use | Use | — |
