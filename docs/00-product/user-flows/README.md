# User Flows by Persona

Comprehensive user flows for each WiseStackAI persona. Each file contains end-to-end journeys with Mermaid flow diagrams, step tables, and alternatives. Team flows (create team, invite, accept/reject) appear in **Org Admin** and **AI/ML Engineer** flows.

**Sources:** [personas.md](../personas.md), [use-cases (index)](../use-cases/README.md), [problem.md](../problem.md), [PRD](../../00_-requirements/product-requirements-document.md). **Custom evaluations** are asynchronous: Control Plane (web) + **Execution Plane** (Python); see [05-eval-pipeline.md](../../02-architecture/05-eval-pipeline.md) and [tier1.md](../use-cases/tier1.md) (UC-1.7).

All use cases are part of **tiered releases**: Tier 0 (platform + system use cases SYS-1–SYS-12), Tier 1 (MVP), Tier 2 (Platform/FinOps + purchase UC-P.1–UC-P.5), Tier 3 (Enterprise).

---

## Purchase and Upgrade Flows (Tier 2)

| File | Summary |
|------|--------|
| [purchase-and-upgrade-user-flows.md](./details/purchase-and-upgrade-user-flows.md) | **Upgrade to paid account** (self-serve), **evaluation credits** (view, use, top-up), **optional drift tracking subscription** (subscribe/cancel), manage payment method and invoices, cancel/downgrade. Primary actors: Org Admin, AI/ML Engineer. Use cases: [tier2.md](../use-cases/tier2.md) (UC-P.1–UC-P.5, **Tier 2**). |

---

## Persona Flow Files

| Persona | File | Summary |
|--------|------|--------|
| **Superadmin** | [superadmin-user-flows.md](./details/superadmin-user-flows.md) | **Create new tenant** (org + invite org admin), manage tenant from detail page (edit/activate/deactivate/add credits), global model registry, platform health, billing, assume role/impersonate for support, tenant audit, system users |
| **Org Admin** | [org-admin-user-flows.md](./details/org-admin-user-flows.md) | Onboard org, invite team, manage users/roles, **team flows** (create team, invite to team, accept/reject invitation, remove from team), billing, SSO, RBAC, audit, integrations |
| **Engineering Leader** | [engineering-leader-user-flows.md](./details/engineering-leader-user-flows.md) | Executive dashboard, approve/override three-tier recommendations, decision history, audit-ready reports, governance audit trail, drift alerts, view team context (read-only) |
| **AI/ML Engineer** | [aiml-engineer-user-flows.md](./details/aiml-engineer-user-flows.md) | Browse registry, create presets, multi-dimensional analysis, three-tier recommendations, golden datasets, custom evaluation, share/export, decision history, drift, **team flows** (create team, invite, accept/reject, switch team), trace view |
| **Platform Lead** | [platform-lead-user-flows.md](./details/platform-lead-user-flows.md) | Compliance policies, data residency, cost guardrails, drift monitoring and alerts, compliance dashboard, governance audit trail, audit reports, multi-workload presets, approval workflows, integration channels |
| **Finance User** | [finance-user-user-flows.md](./details/finance-user-user-flows.md) | TCO dashboard, cost simulation and forecasting, three-tier recommendations (budget view), economic drift alerts, export/schedule financial reports, cost optimization visibility |

---

## Team Flows (Cross-Persona)

- **Create team:** Org Admin ([3.1](./details/org-admin-user-flows.md#flow-31-create-a-team)), AI/ML Engineer ([6.1](./details/aiml-engineer-user-flows.md#flow-61-create-a-team-engineer-or-org-admin))
- **Invite to team:** Org Admin ([3.2](./details/org-admin-user-flows.md#flow-32-invite-user-to-join-a-team)), AI/ML Engineer ([6.2](./details/aiml-engineer-user-flows.md#flow-62-invite-someone-to-your-team))
- **Accept invitation:** Org Admin ([3.3](./details/org-admin-user-flows.md#flow-33-accept-an-invitation-to-join-a-team-user)), AI/ML Engineer ([6.3](./details/aiml-engineer-user-flows.md#flow-63-accept-an-invitation-to-join-a-team))
- **Reject invitation:** Org Admin ([3.4](./details/org-admin-user-flows.md#flow-34-reject-an-invitation-to-join-a-team-user)), AI/ML Engineer ([6.4](./details/aiml-engineer-user-flows.md#flow-64-reject-an-invitation-to-join-a-team))
- **Remove from team:** Org Admin ([3.5](./details/org-admin-user-flows.md#flow-35-remove-user-from-team))

---

## Tier Mapping

All use cases are part of tiered releases. No separate "Purchase" or "System" bucket — they are Tier 2 and Tier 0 respectively.

- **Tier 0 (Platform + System):** Superadmin flows; **system use cases SYS-1–SYS-12** (bootstrap, schema, RBAC seed, model registry seed, provision org, create team, invite user, create project, system config, billing tiers, API keys, audit log). See [use-cases-system.md](../use-cases/use-cases-system.md) and [tier0.md](../use-cases/tier0.md).
- **Tier 1 (MVP):** Org Admin (onboarding, users, teams), AI/ML Engineer (registry, presets, evaluations, datasets, sharing, decision history), Engineering Leader (dashboard, approve, history)
- **Tier 2 (Platform/FinOps + Purchase):** Platform Lead (guardrails, drift, multi-workload), Finance User (TCO, simulation, reports), AI/ML Engineer (act on drift); **purchase/upgrade UC-P.1–UC-P.5** (upgrade, credits, drift add-on, subscription management). See [tier2.md](../use-cases/tier2.md).
- **Tier 3 (Enterprise):** Org Admin (SSO, RBAC, integrations), Platform Lead (compliance, data residency, audit, approval workflows)
