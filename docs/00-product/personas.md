# WiseStackAI — Personas

This is the one home for personas. It has two views: **buyers** (who pays and why) and **users** (who signs in and what they do). The problem these people share is in [problem.md](problem.md). Personas are not roles: each user gets one of the six system roles, and permissions come from the role. Roles and permissions: [`docs/03-modules/rbac.md`](../03-modules/rbac.md).

---

## Buyers

| Buyer | Typical title | Budget | Buying trigger | Success looks like |
| --- | --- | --- | --- | --- |
| **Strategic Technologist** | CTO, VP Engineering, Head of AI | Innovation | Faster, defensible model decisions | "I can defend every model choice with data." |
| **Practitioner** | AI/ML engineer, data scientist | Engineering tooling | Less trial-and-error testing | "I test a new model on our data in minutes." |
| **Guardian** | Platform, infra or MLOps lead | Operational reliability | Guardrails across many AI projects | "Every project passes compliance and cost checks." |
| **Optimizer** | FinOps, finance, procurement | Cost savings | Unexplained or rising AI spend | "I can forecast AI spend and show savings." |
| **Risk Officer** | CISO, compliance, legal, DPO | Risk mitigation | Regulation (EU AI Act, HIPAA, GDPR) or an audit | "Every model in production has an audit trail." |

**How a deal usually moves**

1. A **Practitioner** tries the product on the Free plan and validates it on real work.
2. A **Strategic Technologist** sponsors wider use after seeing time and cost data.
3. A **Guardian** checks integration and governance needs.
4. An **Optimizer** approves the budget on the savings story.
5. A **Risk Officer** signs off on compliance and audit.

Practitioners drive bottom-up adoption; the largest deals need the Technologist, the Optimizer and the Risk Officer. Buyer pain points in more depth: [problem.md](problem.md). Marketing pages: [`docs/features/marketing-site.md`](../features/marketing-site.md).

---

## Users

| User | Usual role | What they do in WiseStackAI |
| --- | --- | --- |
| **Superadmin** | `superadmin` | Runs the platform for all tenants |
| **Org Admin** | `org_admin` | Runs one organization: members, billing, settings |
| **AI/ML Engineer** | `team_admin` or `team_member` | Builds projects, datasets and benchmarks; proposes decisions |
| **Platform Lead** | `org_admin` | Sets governance: compliance, approvals, guardrails, drift watch |
| **Engineering Leader** | `org_admin` or `team_admin` (both can approve) | Reviews and approves decisions; reads dashboards and reports |
| **Finance User** | `viewer` | Reads cost, spend and reports |
| **Security / Compliance Reviewer** | `viewer` to read; `org_admin` to export the audit log | Checks data handling and exports audit evidence |

Every plan gets every feature (only drift watch waits on a release flag), so personas are not tied to plans.

### Superadmin

A WiseStackAI staff member, outside any customer organization.

- Creates tenants, edits them, suspends or reactivates them, changes their plan and adds credits.
- Maintains the global model registry: provider sources, registry refresh jobs, staged models.
- Uses Platform Ops to watch and cancel jobs across tenants ([platform-ops.md](platform-ops.md)).
- Turns feature flags on per organization, including the drift release flag.
- Reads the cross-tenant audit log, logs and spend.
- Can assume an organization to see the app as it does. User impersonation does not exist.

### Org Admin

The customer's administrator.

- Completes onboarding, creates teams, invites members (invites are emailed and can be re-sent), changes roles, deactivates, removes and restores members. The last Org Admin cannot be removed.
- Manages plan, credits and payment through billing.
- Sets org settings: model access, AI defaults, integrations (webhooks), API keys.

### AI/ML Engineer

The main hands-on user.

- Creates a project for a use case and keeps its prompts there.
- Runs Quick Compare to get a shortlist, and uses the registry, Compare and model collections.
- Adds golden datasets by upload, sample copy or drafting from documents; fixes or acknowledges personal-data findings.
- Runs benchmarks, reads results and traces, and proposes a recommended model for approval.
- Acts on drift alerts for the project's approved models.

### Platform Lead

Sets the rules others work within.

- Creates compliance policies (frameworks, allowed and denied regions).
- Sets who approves decisions, whether approval is required, and whether self-approval is allowed.
- Sets the personal-data policy for datasets, cost guardrails and model access.
- Configures drift watch on approved models (when the drift release flag is on).

### Engineering Leader

Uses the product to decide, not to build.

- Reviews proposed decisions, comments, and approves, rejects or asks for changes.
- Reads the dashboard, decision history and planning views.
- Exports decision briefs and governance reports.

### Finance User

- Reads planning (projected cost, workload profiles, guardrails) and spend, and supplies real usage totals where a project is live.
- Reviews the Budget recommendation next to Performance and Balanced.
- Exports cost-planning reports.

### Security / Compliance Reviewer

The in-product face of the Risk Officer buyer.

- Reads compliance posture and the org audit log, and exports it.
- Checks dataset personal-data scan status and decision briefs.

---

## Typical flow

1. **Superadmin** provisions the organization and keeps the registry current.
2. **Org Admin** onboards members and sets billing.
3. **Platform Lead** sets compliance, approval and data policies.
4. **AI/ML Engineer** creates a project, compares models, adds a golden dataset, runs a benchmark and proposes a model.
5. **Engineering Leader** reviews and approves; the model becomes the project's approved model.
6. **Finance User** watches cost and spend.

---

## Wanted by these personas, not built

- SSO/SAML and custom roles (flags exist; no implementation).
- OpenTelemetry export, Slack app, Microsoft Teams and Jira integrations (an incoming Slack webhook works).
- Organization-owned provider accounts (bring your own keys or endpoints).
- PDF exports, scheduled reports, and EU AI Act technical documentation.
- Data residency view of where WiseStackAI itself stores data, BYOC or on-prem hosting.
