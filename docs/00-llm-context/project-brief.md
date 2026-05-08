# WiseStackAI — Project Brief (LLM context)

**Purpose:** High-level product and architecture orientation for agents and engineers. Canonical problem definition, personas, and use cases live under `docs/00-product/`. This brief aligns with the [Product Requirements Document](../00_-requirements/product-requirements-document.md).

---

## Executive summary

**WiseStackAI** is a **vendor-neutral decision intelligence platform** for enterprise AI teams. It replaces weeks of fragmented research and one-off evaluations with a **single system of record**: a continuously updated **model registry**, structured requirements (**presets**), workload-grounded evaluation (**golden datasets**), **multi-dimensional** comparison (performance, cost, compliance, latency), and **three-tier** recommendations (**Performance**, **Budget**, **Balanced**). The product reduces time-to-decision, surfaces overspend, and supports governance through **audit trails**, **drift awareness**, and (in higher tiers) **compliance and FinOps**.

**One-line value:** Define requirements once; get ongoing, data-backed recommendations as the LLM market changes.

---

## Problem we solve

Enterprises face a fast-moving market (**100+ models, 20+ providers**), **no single source of truth**, and **constant change** in pricing and capabilities. That drives overlapping pains: decision complexity (40–80 hours per initiative), re-evaluation burden, compliance risk, **3–5×** typical overspend from poor model–provider fit, and fragmented tooling with weak auditability.

**Who feels it:** engineering leaders (defensible ROI), AI/ML engineers (trial-and-error), platform teams (guardrails), finance (TCO and forecast). Role detail: [`docs/00-product/personas.md`](../00-product/personas.md).

---

## Vision and positioning

- **Vision:** The place where enterprises **compare, evaluate, monitor, and govern** LLM choices—with decisions tied to **evidence**, not anecdotes.
- **Positioning:** Decision platform, not a single-model wrapper: **neutral scoring**, **continuous registry**, **drift-aware** operations, and **exportable** rationale for leadership and auditors.

---

## In-product personas (summary)

| Persona | Role | Primary job in WiseStackAI |
| --- | --- | --- |
| **Superadmin** | Platform operator (WiseStackAI) | Tenants, global registry, system health, cross-org billing admin |
| **Org Admin** | Customer org administrator | Users, teams, billing/SSO (where applicable), org settings |
| **Engineering Leader** | CTO / VP Eng / Head of AI | Executive visibility, approve high-stakes recommendations, exports |
| **AI/ML Engineer** | IC / data scientist | Presets, golden datasets, evaluations, analysis, traces |
| **Platform Lead** | Platform / MLOps | Policies, guardrails, drift config, org-wide oversight |
| **Finance User** | FinOps / procurement | TCO views, forecasts, financial exports (tier-dependent) |

Buyer/economic personas (GTM): [`docs/00-product/personas-for-marketing.md`](../00-product/personas-for-marketing.md).

---

## Scope: tiered releases

Capabilities roll out in **four tiers**. IDs and flows: [`docs/00-product/use-cases/README.md`](../00-product/use-cases/README.md), [`docs/00-product/user-flows/0-traceability-persona-goal-flow-uc.md`](../00-product/user-flows/0-traceability-persona-goal-flow-uc.md).

| Tier | Name | Emphasis |
| --- | --- | --- |
| **0** | Platform foundation | Tenant provisioning, global registry curation, RBAC seed, org/team/project lifecycle, billing tiers, API keys, audit infrastructure (**SYS-1–SYS-12**). Not end-user marketing features; required for higher tiers. |
| **1** | Team plan (MVP) | Registry browse/filter, **presets**, **multi-dimensional analysis**, **three-tier recommendations**, **golden datasets**, **custom evaluation**, share/export, **decision history**, org user/role management. Pains P1, P2. |
| **2** | Platform / FinOps | TCO, cost simulation/forecasting, guardrails, **drift** monitoring/alerts, financial export, multi-workload presets, purchase/upgrade flows. Pains P4, P2 (via drift). Requires Tier 1. |
| **3** | Enterprise governance | Compliance policies and dashboard, audit-ready reports, governance trail, **data residency** filtering, **SSO/SAML**, RBAC depth, integrations (API keys, webhooks, notifications). Pains P3, P5. Requires Tier 1 + Tier 2 (including commercial flows per tier docs). |

---

## Core capability themes (cross-tier)

1. **Continuous model registry** — Providers and models with pricing, capabilities, benchmarks, compliance metadata.
2. **Presets and matching** — Encode requirements once; reuse across initiatives and teams.
3. **Evaluation on golden data** — Application-specific signal beyond generic benchmarks alone.
4. **Multi-dimensional analysis and three-tier recommendations** — Explicit trade-offs (performance, budget, balanced).
5. **Decision history and reporting** — Shareable outputs and traceability.
6. **FinOps (Tier 2+)** — TCO, simulation, guardrails, economic drift, CFO-ready exports.
7. **Governance (Tier 3)** — Policy-driven filtering, dashboards, audit trails, residency, SSO/RBAC, integrations.

Non-functional expectations (from platform specs): **multi-tenant isolation**, **immutable audit logging** for governed actions, **idempotent** bootstrap/migrations.

---

## Success measures (directional)

| Theme | Indicators (examples) |
| --- | --- |
| Speed | Time from new initiative to shortlist vs. baseline research |
| Cost | Savings from better model fit; forecast accuracy (FinOps) |
| Risk | Compliance filtering coverage; audit completeness |
| Adoption | Active presets, evaluations, returning use |
| Continuity | Drift alerts acknowledged; follow-up evaluations when relevant |

---

## Engineering: evaluation and control plane (this repo)

Custom evaluations are moving to a **four-bucket** architecture. The **web repo** (`wisestackai-web`) owns the **Control Plane** (Astro SSR + API routes, persistence, BullMQ producer/consumer, internal callbacks, future SSE and metrics). **Execution** (model inference, sandboxed tool runs, trace emission) lives in a **separate Python project** (`wisestackai-api`): **Execution Plane** (FastAPI) and **Sandbox Runtime** (Docker). The browser **never** calls Python directly; only Astro server routes do.

- **Canonical wire formats:** JSON Schemas in repo root [`contracts/`](../../contracts/) (mirrored into the Python project). TypeScript validators: `src/lib/modules/cross-service-contracts/`.
- **Implementation plans:** [`tasks/eval-implementation-plan.md`](../../tasks/eval-implementation-plan.md) (web master plan), [`tasks/eval-phased-implementation-plan.md`](../../tasks/eval-phased-implementation-plan.md) (mock-first phased delivery; `mocks/execution-plane/`).
- **Python handoff:** [`python-service-plan/`](../../python-service-plan/) (copied into the API repo as scaffold).
- **Architecture detail:** [`docs/02-architecture/05-eval-pipeline.md`](../02-architecture/05-eval-pipeline.md), [`docs/02-architecture/02-containers.md`](../02-architecture/02-containers.md).

**Hard boundaries (from spec):** Control Plane does not execute evaluations or run tools inside the Astro process. Execution Plane does not serve user-facing APIs or own product auth. Sandbox does not persist app state or expose public APIs. Python services are **stateless** with respect to WiseStackAI MongoDB; persistence flows through **token-gated** Control Plane callbacks (`/api/internal/evaluations/...`).

---

## Document control and traceability

| Document | Role |
| --- | --- |
| [PRD](../00_-requirements/product-requirements-document.md) | Executive requirements summary; points to `docs/00-product/` |
| [problem.md](../00-product/problem.md) | Problem depth |
| [personas.md](../00-product/personas.md) | Roles and RBAC mapping |
| [use-cases/README.md](../00-product/use-cases/README.md) | UC IDs and module mapping |
| [tier0.md](../00-product/use-cases/tier0.md) … [tier3.md](../00-product/use-cases/tier3.md) | Per-tier specs |

When problem statements, personas, or tier boundaries change, update **canonical files in `docs/00-product/` first**, then refresh the PRD and this brief.

| Version | Date | Notes |
| --- | --- | --- |
| 2.0 | 2026-05-08 | Replaced legacy “AI Stack Pilot” brief; aligned with PRD + eval implementation plans. |
| 1.0 | (prior) | Legacy marketing-oriented brief (retired). |
