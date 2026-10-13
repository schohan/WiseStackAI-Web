# User stories by module

**Canonical product behavior** for WiseStackAI: one page of **user stories** grouped by capability. **SYS-1–SYS-12** (bootstrap, schema, RBAC, tenancy primitives) are specified in [system-use-cases.md](system-use-cases.md). **E2E scenario IDs (F-n)** live in [e2e-test-scenarios.md](e2e-test-scenarios.md).

**Tiers:** **T0** platform foundation · **T1** Team / MVP · **T2** Platform & FinOps + purchase (**UC-P.1–UC-P.5**) · **T3** enterprise governance.

---

## Index

| Area | § |
| --- | --- |
| System (SYS) | [1](#1-system-sys-1sys-12--t0) |
| Tenant & platform admin | [2](#2-tenant--platform-admin-t0) |
| Organization & teams | [3](#3-organization--teams-t0t1) |
| Users & accounts | [4](#4-users--accounts-t1) |
| Model registry & analysis | [5](#5-model-registry--analysis-t1) |
| Presets & portfolios | [6](#6-presets--portfolios-t1t2) |
| Golden datasets | [7](#7-golden-datasets-t1) |
| Evaluations & recommendations | [8](#8-evaluations--recommendations-t1) |
| Reports & decision history | [9](#9-reports--decision-history-t1) |
| Billing & purchase | [10](#10-billing--purchase-t0t2) |
| Cost, TCO, guardrails | [11](#11-cost-tco--guardrails-t2) |
| Drift | [12](#12-drift-t2) |
| Compliance & residency | [13](#13-compliance--residency-t3) |
| Audit & exports | [14](#14-audit--exports-t3) |
| SSO, RBAC, integrations | [15](#15-sso-rbac--integrations-t0t3) |
| Superadmin support | [16](#16-superadmin-support-no-uc-id) |
| Cross-cutting | [17](#17-cross-cutting) |

---

## 1. System (SYS-1–SYS-12 — T0)

See [system-use-cases.md](system-use-cases.md) for dependency order, collections/indexes, RBAC tables, and NFRs.

---

## 2. Tenant & platform admin (T0)

- **UC-0.1** — As **Superadmin**, I provision a customer org (tier, limits) and invite the Org Admin.
- **UC-0.5** — As **Superadmin**, I view/edit a tenant, suspend (reason) or activate, add credits; suspend blocks org login until reactivated.
- **UC-0.2** — As **Superadmin**, I maintain the global model registry for all tenants.
- **UC-0.3** — As **Superadmin**, I monitor platform health and drill into issues.
- **UC-0.6** — As **Superadmin**, I use **Platform Ops** (`/app/admin/ops`) to inspect cross-tenant eval runs, golden synthesis jobs, the live execution-plane queue, and registry refresh jobs (detail, cancel, JSON payloads). See [platform-ops.md](platform-ops.md).
- **UC-0.4** — As **Superadmin**, I manage billing and tiers across orgs.

---

## 3. Organization & teams (T0–T1)

- **UC-1.1** — As **Org Admin**, I complete org profile, settings, create teams, invite users with roles.
- **SYS-6 / teams** — As **Org Admin** (or permitted roles), I create teams; invitees accept or reject team invites; members can be removed from a team.
- **SYS-8** — As **Engineer / admin**, I create projects under a team to group presets, datasets, and evaluations.
- **SYS-7** — Invites use secure tokens, expiry, and seat limits.

---

## 4. Users & accounts (T1)

- **UC-1.10** — As **Org Admin**, I invite users, assign roles/teams, deactivate, reactivate, soft-delete and restore members (sessions revoked on removal); protect last Org Admin; org users do not self-serve “leave org.”
- **UC-1.11** — As a **user**, I soft-delete my account and restore on next login when eligible; invited org users usually do not see account delete.

---

## 5. Model registry & analysis (T1)

- **UC-1.2** — As **AI/ML Engineer**, I discover models by starting from an application **scenario**; with limited input I get initial matches, and as I add more scenario detail the ranking and explanation improve. I can still browse/search/sort the registry and open profiles.
- **UC-1.4** — As **Engineer**, I compare selected or scenario-matched models on performance, cost, latency, data quality, and scenario fit.

---

## 6. Presets & portfolios (T1–T2)

- **UC-1.3** — As **Engineer**, I create **scenario-based presets** that map to application needs, get ranked matching models, optionally add refinement filters (provider preference, capability, context window, latency target, evaluation criteria), select candidate models, share/templates, and optionally link or unlink a **canonical dataset** for validation.
- **UC-2.7** — As **Platform Lead / Engineer**, I work with portfolio-level scenario presets, model-selection overlap, final model lists, and consolidation signals across teams.

---

## 7. Golden datasets (T1)

- **UC-1.6** — As **Engineer**, I add versioned golden datasets by **file upload**, **sample-catalog copy**, or **golden synthesis** (team-owned), validated and shared with the team.
- **UC-1.12** — As **Engineer**, I generate draft goldens from **documents** (PDF/txt/md/docx) or **pasted context groups**, set max goldens per context and expected-output options, review/edit drafts, then **commit** a dataset (credits charged on commit) or **cancel**. Feature-flagged (`FEATURE_GOLDEN_SYNTHESIS`). See [golden-synthesis.md](golden-synthesis.md).

---

## 8. Evaluations & recommendations (T1)

- **UC-1.5** — As **Engineer / Leader**, I get **Performance / Budget / Balanced** recommendations with rationale for the scenario; I can promote one or more recommended models into the scenario's final model list, and overrides are logged.
- **UC-1.7** — As **Engineer**, I run **async** evaluations (queue, worker, Execution Plane) on selected models for a scenario preset. If no model selection exists, I can choose to run the evaluation on all models matching that scenario preset. I see status through completion, get reports, and may **accept a validated selection** on a preset and link canonical dataset if missing. Traces when shipped.
- **UC-1.14** — As **Engineer**, I keep **prompt templates** in the workspace (**Prompts**, beside Model Matcher and Evaluations), share them as private, team, or organization, and insert that text when I try one registry model or start a Model Matcher run. Spec: [prompts/module-context.md](../03-modules/prompts/module-context.md). Not built.
- **Leader** — Executive dashboard, approve/override with reasons, compliance summary widgets (T1 visibility; T3 compliance depth).

---

## 9. Reports & decision history (T1)

- **UC-1.8** — As **Engineer / Leader**, I share reports in-app and export PDF/CSV.
- **UC-1.9** — As **Engineer / Leader**, I search decision history and preset governance timelines when champions exist.

---

## 10. Billing & purchase (T0–T2)

- **UC-0.4** — Superadmin cross-org billing (see §2).
- **Org Admin** — View plan, usage vs limits, upgrade path (T1/T2).
- **UC-P.1–UC-P.5** — Self-serve upgrade, credits balance/use/top-up, drift add-on subscribe/cancel, payment method and invoices, cancel/downgrade (T2).

---

## 11. Cost, TCO & guardrails (T2)

- **UC-2.1** — As **Finance / Leader**, I view TCO by team, project, provider, model, time, with overspend signals.
- **UC-2.2** — As **Finance / Engineer**, I simulate cost and scenarios (e.g. low/medium/high volume).
- **UC-2.3** — As **Platform Lead**, I set org cost guardrails and handle override requests.
- **UC-2.6** — As **Finance**, I export CFO-ready financial reports.
- **Finance** — Budget-focused view of three-tier options and economic drift digests.

---

## 12. Drift (T2)

- **UC-2.4** — As **Platform Lead**, I configure drift types, thresholds, channels, escalation, and scheduled watches for selected evaluations/final models on scenario presets with canonical dataset + validated selection. Watches also compare newly released models that match the same scenario so teams can reduce token cost without losing target metrics.
- **UC-2.5** — As **Engineer / Finance / Platform Lead**, I triage alerts: acknowledge, re-evaluate (pre-filled when applicable), switch, or add a newly released scenario-matching model to the model selection/final list; workload drift compares baseline vs recent runs.

---

## 13. Compliance & residency (T3)

- **UC-3.1** — As **Platform Lead**, I set org compliance policies that filter models in presets/evals/recommendations.
- **UC-3.5** — As **Platform Lead**, I enforce data residency with region allowlists.
- **UC-3.2** — As **Platform Lead / Leader**, I view org compliance posture and flagged items.

---

## 14. Audit & exports (T3)

- **UC-3.3** — As **Leader / Platform Lead**, I generate audit-ready reports (decision, compliance, cost).
- **UC-3.4** — As **Leader / Platform Lead / Org Admin**, I search an immutable governance audit trail.
- **Superadmin** — Cross-tenant audit views for support.

---

## 15. SSO, RBAC, integrations (T0–T3)

- **SYS-11** — API keys (system/org), hashed storage, shown once (T0).
- **UC-3.6** — Org SSO/SAML and IdP mapping (T3).
- **UC-3.7** — Custom roles, SSO groups, approval workflows (T3).
- **UC-3.8** — Slack, Jira, webhooks, event routing (T3).

---

## 16. Superadmin support (no UC ID)

- Assume role / impersonate with reason, banner, and audit.
- Read-only tenant diagnostics.
- Manage platform operator (Superadmin) accounts.

---

## 17. Cross-cutting

- **Isolation:** API and UI enforce `organizationId`; users only see orgs they belong to.
- **Eval stack:** Control Plane + Execution Plane; async contract in [02-architecture/05-eval-pipeline.md](../02-architecture/05-eval-pipeline.md).

---

## ID → section

| IDs | § |
| --- | --- |
| SYS-* | [1](#1-system-sys-1sys-12--t0) (detail in [system-use-cases.md](system-use-cases.md)) |
| UC-0.* | [2](#2-tenant--platform-admin-t0) |
| UC-1.* | [3](#3-organization--teams-t0t1)–[9](#9-reports--decision-history-t1) |
| UC-P.* | [10](#10-billing--purchase-t0t2) |
| UC-2.* | [11](#11-cost-tco--guardrails-t2)–[12](#12-drift-t2) |
| UC-3.* | [13](#13-compliance--residency-t3)–[15](#15-sso-rbac--integrations-t0t3) |
