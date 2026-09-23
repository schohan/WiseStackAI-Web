# WiseStackAI — Project Brief (LLM context)

**Purpose:** High-level product and architecture orientation for agents and engineers. Canonical problem definition, personas, and use cases live under `docs/00-product/`. This brief aligns with the [Product Requirements Document](../00_-requirements/product-requirements-document.md).

---

## Executive summary

**WiseStackAI** is a **vendor-neutral decision intelligence platform** for enterprise AI teams. It replaces weeks of fragmented research and one-off evaluations with a **single system of record**: a continuously updated **model registry** (staged ingest → live inference catalog), scenario **workspaces**, **catalog compare**, **model collections**, **neutral scoring** (Trials preview), workload-grounded evaluation (**golden datasets**), and **three-tier** recommendations (**Performance**, **Budget**, **Balanced**). The product reduces time-to-decision, surfaces overspend, and supports governance through **audit trails**, **drift/new-model watch**, and (in higher tiers) **compliance and FinOps**.

**One-line value:** Define a scenario once; improve recommendations as evidence grows; keep final model choices current as the LLM market changes.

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
| **Superadmin** | Platform operator (WiseStackAI) | Tenants, global registry (staged/inference/refresh), **scoring weights and boosts**, system health, Platform Ops, cross-org billing admin |
| **Org Admin** | Customer org administrator | Users, teams, billing/SSO (where applicable), org settings |
| **Engineering Leader** | CTO / VP Eng / Head of AI | Executive visibility, approve high-stakes recommendations, exports |
| **AI/ML Engineer** | IC / data scientist | Workspaces, catalog browse/compare, collections, golden datasets, evaluations |
| **Platform Lead** | Platform / MLOps | Policies, guardrails, drift config, org-wide oversight |
| **Finance User** | FinOps / procurement | TCO views, forecasts, financial exports (tier-dependent) |

Buyer/economic personas (GTM): [`docs/00-product/personas-for-marketing.md`](../00-product/personas-for-marketing.md).

---

## Scope: tiered releases

Capabilities roll out in **four tiers**. Canonical specs: [`user-stories-by-module.md`](../00-product/user-stories-by-module.md), [`system-use-cases.md`](../00-product/system-use-cases.md).

| Tier | Name | Emphasis |
| --- | --- | --- |
| **0** | Platform foundation | Tenant provisioning, global registry curation (staged → inference + **registry refresh**), RBAC seed, org/team/project lifecycle, billing tiers, API keys, audit infrastructure, **Platform Ops** (**SYS-1–SYS-12**, **UC-0.6**), **model scoring** admin. Not end-user marketing features; required for higher tiers. |
| **1** | Team plan (MVP) | Scenario **workspaces**, candidate **model selections**, **catalog compare**, **model collections**, **model scoring / Trials preview**, **three-tier recommendations**, **golden datasets** (upload, sample catalog, or **synthesis**), **custom evaluation**, final model selection, share/export, **decision history**, org user/role management. Pains P1, P2. |
| **2** | Platform / FinOps | TCO, cost simulation/forecasting, guardrails, scheduled **drift/new-model watch** for selected evaluations/final models, financial export, multi-scenario presets, purchase/upgrade flows. Pains P4, P2 (via drift). Requires Tier 1. |
| **3** | Enterprise governance | Compliance policies and dashboard, audit-ready reports, governance trail, **data residency** filtering, **SSO/SAML**, RBAC depth, integrations (API keys, webhooks, notifications). Pains P3, P5. Requires Tier 1 + Tier 2 (including **UC-P.1–UC-P.5**). |

---

## Core capability themes (cross-tier)

1. **Continuous model registry** — Staged ingest (OpenRouter / Artificial Analysis) promoted to a live **inference** catalog with pricing, capabilities, benchmarks, compliance metadata.
2. **Scenario workspaces and matching** — Encode an application scenario once; get an initial answer with limited input and improve rankings as more data is added.
3. **Model selection, collections, and final model promotion** — Named **collections** of inference models; users select candidates, evaluate them, then promote final models per scenario.
4. **Catalog compare** — Spreadsheet of published scores for 2–10 models (`/app/compare`, UC-1.4). Not an evaluation and not a trial run.
5. **Neutral scoring / Model Matcher** — Weighted composite score + superadmin **manual boost**; tenant `trials/preview` returns the top N; workspace Model Matcher tab runs a prompt bake-off (OpenRouter chat on the Execution Plane when `FEATURE_OPENROUTER_MODEL_MATCHER` is on). Flag: `enableModelMatcher`. Modules: [model-scoring](../03-modules/model-scoring/module-context.md), [model-matcher](../03-modules/model-matcher/module-context.md).
6. **Evaluation on golden data** — Application-specific signal beyond generic benchmarks alone; if no model selection exists, evaluations can use all models matching the scenario.
7. **Golden synthesis** — Draft goldens from documents or pasted contexts, human review, then commit as a dataset ([golden-synthesis.md](../00-product/golden-synthesis.md)).
8. **Three-tier recommendations** — Explicit trade-offs (performance, budget, balanced).
9. **Decision history and reporting** — Shareable outputs and traceability.
10. **Platform Ops (Superadmin)** — Cross-tenant eval, synthesis, **trial**, execution-plane, and registry-refresh jobs ([platform-ops.md](../00-product/platform-ops.md)). Scoring UI is on `/app/admin/registry?tab=scoring`, not Ops.
11. **FinOps (Tier 2+)** — TCO, simulation, guardrails, economic drift, CFO-ready exports.
12. **Governance (Tier 3)** — Policy-driven controls, dashboards, audit trails, residency, SSO/RBAC, integrations.

Non-functional expectations (from platform specs): **multi-tenant isolation**, **immutable audit logging** for governed actions, **idempotent** bootstrap/migrations.

---

## Success measures (directional)

| Theme | Indicators (examples) |
| --- | --- |
| Speed | Time from new scenario to model selection/final decision vs. baseline research |
| Cost | Savings from better model fit; forecast accuracy (FinOps) |
| Risk | Compliance filtering coverage; audit completeness |
| Adoption | Active scenario presets, model selections, evaluations, final model lists, returning use |
| Continuity | Watches configured; drift/new-model alerts acknowledged; follow-up evaluations when relevant |

---

## Engineering: evaluation and control plane (this repo)

Custom evaluations use a **Control Plane + Execution Plane** split. The **web repo** (`wisestackai-web`) owns the **Control Plane** (Astro SSR + API routes, persistence, HTTP clients, admin/ops). **Current runtime:** evaluations and synthesis are submitted over HTTP via `evaluation-backend-client` to `EVALUATION_BACKEND_URL` (mock at `mocks/execution-plane/` in local dev). **There is no BullMQ/Redis in this repo today.** Queue-based orchestration, push callbacks, SSE, and metrics remain the **target** design. **Execution** (model inference, sandboxed tool runs, trace emission) lives in a **separate Python project** (`wisestackai-api`): **Execution Plane** (FastAPI) and **Sandbox Runtime** (Docker). The browser **never** calls Python directly; only Astro server routes do.

- **Canonical wire formats:** JSON Schemas in repo root [`contracts/`](../../contracts/) (mirrored into the Python project). TypeScript validators: `src/lib/modules/cross-service-contracts/`. Eval **and** golden-synthesis payloads share this folder.
- **Implementation plans:** [`tasks/eval-implementation-plan.md`](../../tasks/eval-implementation-plan.md) (web master plan), [`tasks/eval-phased-implementation-plan.md`](../../tasks/eval-phased-implementation-plan.md) (mock-first phased delivery; `mocks/execution-plane/`).
- **Python handoff:** [`python-service-plan/`](../../python-service-plan/) (copied into the API repo as scaffold).
- **Architecture detail:** [`docs/02-architecture/05-eval-pipeline.md`](../02-architecture/05-eval-pipeline.md), [`docs/02-architecture/02-containers.md`](../02-architecture/02-containers.md). Current vs target: [`src/lib/modules/eval-orchestrator/design.md`](../../src/lib/modules/eval-orchestrator/design.md).

**Hard boundaries (from spec):** Control Plane does not execute evaluations or run tools inside the Astro process. Execution Plane does not serve user-facing APIs or own product auth. Sandbox does not persist app state or expose public APIs. Python services are **stateless** with respect to WiseStackAI MongoDB. Persistence stays on the Control Plane.

---

## Document control and traceability

| Document | Role |
| --- | --- |
| [PRD](../00_-requirements/product-requirements-document.md) | Executive requirements summary; points to `docs/00-product/` |
| [problem.md](../00-product/problem.md) | Problem depth |
| [personas.md](../00-product/personas.md) | Roles and RBAC mapping |
| [user-stories-by-module.md](../00-product/user-stories-by-module.md) | User stories and UC/SYS IDs by module |
| [golden-synthesis.md](../00-product/golden-synthesis.md) | Golden synthesis product spec (UC-1.12) |
| [platform-ops.md](../00-product/platform-ops.md) | Superadmin Platform Ops (UC-0.6) |
| [model-scoring module-context](../03-modules/model-scoring/module-context.md) | Catalog ranking + Trials preview (Phase A). Product UCs UC-0.7 / UC-1.13 are planned, not written. |
| [model-trials module-context](../03-modules/model-matcher/module-context.md) | Workspace trial jobs with OpenRouter chat (Phase C; mock fallback). |
| [system-use-cases.md](../00-product/system-use-cases.md) | SYS-1–SYS-12 (Tier 0 infrastructure) |
| [e2e-test-scenarios.md](../00-product/e2e-test-scenarios.md) | E2E flow IDs (F-n) |

When problem statements, personas, or tier boundaries change, update **canonical files in `docs/00-product/` first**, then refresh the PRD and this brief.

| Version | Date | Notes |
| --- | --- | --- |
| 2.4 | 2026-09-22 | Model Matcher Phase C: OpenRouter chat on the Execution Plane, partial failure. |
| 2.3 | 2026-09-22 | Model Matcher Phase B: mock jobs, workspace tab, Ops Model Matcher tab. |
| 2.2 | 2026-09-22 | Scoring Phase A, inference catalog, collections, catalog compare, HTTP eval path. |
| 2.1 | 2026-09-20 | Golden synthesis + Platform Ops product specs. |
| 2.0 | 2026-05-08 | Replaced legacy “AI Stack Pilot” brief; aligned with PRD + eval implementation plans. |
| 1.0 | (prior) | Legacy marketing-oriented brief (retired). |
