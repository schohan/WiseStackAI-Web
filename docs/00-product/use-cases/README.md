# Use Cases — Index

**Canonical specs (single source of truth)** — all application and purchase use cases live in this folder. No duplication: the broken-down files below are the only source. Legacy single-file versions are in [../archive/](../archive/) ([use-cases.md](../archive/use-cases.md), [use-cases-purchase-and-upgrade.md](../archive/use-cases-purchase-and-upgrade.md)) for reference only.

| Spec | Scope | File |
| --- | --- | --- |
| Tier 0 | Platform Foundation | [tier0.md](tier0.md) |
| Tier 1 | Team Plan (MVP) | [tier1.md](tier1.md) |
| Tier 2 | Platform / FinOps | [tier2.md](tier2.md) |
| Tier 3 | Enterprise Governance | [tier3.md](tier3.md) |
| Purchase | UC-P.x (billing / upgrade) | [purchase.md](purchase.md) |
| System | SYS-1–SYS-12 (infrastructure) | [../../01-platform/use-cases-system.md](../../01-platform/use-cases-system.md) |

**Bounded context:** When working on a module, open the **tier excerpt** (tier0–tier3) or **purchase.md** that contains that module's use cases. When you change a use case, edit the file in this folder only.

---

## Module overview

Use this when working inside a module or moving code: it shows which tiers and full specs impact each module, so you know what features are affected.

| Module | Tier(s) | Full spec(s) |
| --- | --- | --- |
| admin | T0, SYS | [tier0.md](tier0.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| analysis | T1, T2 | [tier1.md](tier1.md), [tier2.md](tier2.md) |
| api-key | T3, SYS | [tier3.md](tier3.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| audit | T3, SYS | [tier3.md](tier3.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| auth | T3, SYS | [tier3.md](tier3.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| billing | T0, T2, Purchase, SYS | [tier0.md](tier0.md), [tier2.md](tier2.md), [purchase.md](purchase.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| compliance | T3 | [tier3.md](tier3.md) |
| drift | T2 | [tier2.md](tier2.md) |
| evaluation | T1 | [tier1.md](tier1.md) |
| golden-dataset | T1 | [tier1.md](tier1.md) |
| invite | T1, SYS | [tier1.md](tier1.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| membership | T1, T3, SYS | [tier1.md](tier1.md), [tier3.md](tier3.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| model-registry | T0, T1 | [tier0.md](tier0.md), [tier1.md](tier1.md) |
| notification | T2, T3 | [tier2.md](tier2.md), [tier3.md](tier3.md) |
| organization | T0, T1, SYS | [tier0.md](tier0.md), [tier1.md](tier1.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| preset | T1, T2 | [tier1.md](tier1.md), [tier2.md](tier2.md) |
| project | T1, SYS | [tier1.md](tier1.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| rbac | T3, SYS | [tier3.md](tier3.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| recommendation-engine | T1 | [tier1.md](tier1.md) |
| report | T1, T2, T3 | [tier1.md](tier1.md), [tier2.md](tier2.md), [tier3.md](tier3.md) |
| system-config | T2, SYS | [tier2.md](tier2.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| team | T1, SYS | [tier1.md](tier1.md), [use-cases-system.md](../../01-platform/use-cases-system.md) |
| webhook | T3 | [tier3.md](tier3.md) |

---

## Tier overview

| Tier | Name | Full spec |
| --- | --- | --- |
| T0 | Platform Foundation | [tier0.md](tier0.md) |
| T1 | Team Plan (MVP) | [tier1.md](tier1.md) |
| T2 | Platform / FinOps | [tier2.md](tier2.md) |
| T3 | Enterprise Governance | [tier3.md](tier3.md) |
| Purchase | UC-P.x | [purchase.md](purchase.md) |

---

## UC → module index

| Use case | Owning module(s) | Tier |
| --- | --- | --- |
| UC-0.1 Provision Customer Organization | admin, organization | T0 |
| UC-0.2 Manage Global Model Registry | model-registry | T0 |
| UC-0.3 Monitor Platform Health | admin | T0 |
| UC-0.4 Manage Billing and Subscriptions | billing | T0 |
| UC-0.5 Manage Tenant from Detail Page | admin | T0 |
| UC-1.1 Onboard Organization and Invite Team | organization, team, invite | T1 |
| UC-1.2 Browse and Filter Model Registry | model-registry | T1 |
| UC-1.3 Create and Manage Presets | preset, project | T1 |
| UC-1.4 Multi-Dimensional Model Analysis | model-registry, preset, evaluation, analysis | T1 |
| UC-1.5 Three-Tier Recommendations | preset, recommendation-engine | T1 |
| UC-1.6 Upload and Manage Golden Datasets | golden-dataset, project | T1 |
| UC-1.7 Run Custom Evaluation | evaluation, golden-dataset, recommendation-engine, project | T1 |
| UC-1.8 Share and Export Evaluation Results | evaluation, report | T1 |
| UC-1.9 View Decision History | evaluation | T1 |
| UC-1.10 Manage Organization Users and Roles | membership | T1 |
| UC-2.1 View TCO Dashboard | billing (TCO) | T2 |
| UC-2.2 Model Cost Simulation | billing / analysis | T2 |
| UC-2.3 Set Cost Guardrails | billing / system-config | T2 |
| UC-2.4 Configure Drift Monitoring | drift | T2 |
| UC-2.5 Receive and Act on Drift Alert | drift, notification | T2 |
| UC-2.6 Export Financial Reports | report | T2 |
| UC-2.7 Multi-Workload Presets | preset | T2 |
| UC-3.1 Configure Compliance Policies | compliance | T3 |
| UC-3.2 View Compliance Dashboard | compliance | T3 |
| UC-3.3 Generate Audit-Ready Reports | report | T3 |
| UC-3.4 Review Governance Audit Trail | audit | T3 |
| UC-3.5 Data Residency Filtering | compliance | T3 |
| UC-3.6 SSO/SAML Integration | auth (future) | T3 |
| UC-3.7 RBAC | rbac, membership | T3 |
| UC-3.8 Integration Channels | api-key, webhook, notification | T3 |
| UC-P.1 Upgrade to a Paid Account | billing | Purchase |
| UC-P.2 View and Use Evaluation Credits | billing | Purchase |
| UC-P.3 Purchase or Top-Up Evaluation Credits | billing | Purchase |
| UC-P.4 Subscribe to Drift Tracking (Optional Add-On) | billing | Purchase |
| UC-P.5 Manage Subscription and Payment Method | billing | Purchase |

---

## Module → UC index

| Module | Use cases |
| --- | --- |
| admin | UC-0.1, UC-0.3, UC-0.5, SYS-1, SYS-5 |
| analysis | UC-1.4, UC-2.2 |
| api-key | SYS-11, UC-3.8 |
| audit | UC-3.4, SYS-12 |
| billing | UC-0.4, UC-P.1–UC-P.5, SYS-10, UC-2.1, UC-2.2, UC-2.3 |
| compliance | UC-3.1, UC-3.2, UC-3.5 |
| drift | UC-2.4, UC-2.5 |
| evaluation | UC-1.4, UC-1.7, UC-1.8, UC-1.9 |
| golden-dataset | UC-1.6 |
| invite | UC-1.1, SYS-7 |
| membership | UC-1.10, SYS-3, SYS-7 |
| model-registry | UC-0.2, UC-1.2, UC-1.4 |
| notification | UC-2.5, UC-3.8 |
| organization | UC-0.1, UC-1.1, SYS-5 |
| preset | UC-1.3, UC-1.4, UC-1.5, UC-2.7 |
| project | SYS-8, UC-1.3, UC-1.6, UC-1.7 |
| rbac | SYS-3, UC-3.7 |
| recommendation-engine | UC-1.5, UC-1.7 |
| report | UC-1.8, UC-2.6, UC-3.3 |
| system-config | SYS-9 |
| team | UC-1.1, SYS-6 |
| webhook | UC-3.8 |

---

## SYS → module index

| SYS | Use case | Module(s) |
| --- | --- | --- |
| SYS-1 | Bootstrap Superadmin | admin (seed), auth |
| SYS-2 | Initialize Database Schema | db/migrations |
| SYS-3 | Seed RBAC Roles & Permissions | rbac, membership |
| SYS-4 | Seed Global Model Registry | model-registry (seed) |
| SYS-5 | Provision Organization | organization, admin |
| SYS-6 | Create Team | team, organization |
| SYS-7 | Invite & Onboard User | invite, membership, auth |
| SYS-8 | Create Project | project |
| SYS-9 | System Settings & Feature Flags | system-config |
| SYS-10 | Billing & Subscription Tiers | billing |
| SYS-11 | Provision API Keys | api-key |
| SYS-12 | Audit Log Infrastructure | audit |
