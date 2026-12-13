# WiseStackAI — Product Requirements Document (PRD)

**Status:** Living document  
**Audience:** Product, engineering, design, and executive stakeholders  
**Canonical detail:** Problem definition, personas, and use cases live in [`docs/00-product/`](../00-product/); this PRD summarizes and orients.

---

## 1. Executive summary

**WiseStackAI** is a **vendor-neutral decision intelligence platform** for enterprise AI teams. It replaces weeks of fragmented research and one-off benchmarks with a **single system of record**: a continuously updated model registry, scenario-based presets, progressive model discovery, workload-grounded benchmark (**golden datasets**, including **AI synthesis** of draft goldens from documents or context text), **multi-dimensional** comparison (performance, cost, latency, scenario fit), and **three-tier** recommendations (Performance, Budget, Balanced). Superadmins operate **Platform Ops** for cross-tenant eval and synthesis jobs. The product reduces time-to-decision, surfaces overspend, and supports governance through **audit trails**, **drift/new-model watch**, and (in higher tiers) **compliance and FinOps** capabilities.

**One-line value:** Define a scenario once; improve recommendations as evidence grows; keep final model choices current as the LLM market changes.

---

## 2. Problem we solve

Enterprises face a fast-moving market (**100+ models, 20+ providers**), **no single source of truth**, and **constant change** in pricing and capabilities. That drives five overlapping pains:

| # | Pain | Effect |
|---|------|--------|
| P1 | Decision complexity at scale | 40–80 hours of research per new AI initiative |
| P2 | Re-benchmark burden | Golden-set reruns and compute cost; “best” choice goes stale quickly |
| P3 | Compliance and governance risk | Manual mapping of HIPAA, GDPR, SOC2, residency, etc. |
| P4 | Cost leakage | Typical 3–5× overspend from poor model–provider fit |
| P5 | Fragmented tooling | Spreadsheets, Slack, tribal knowledge; weak auditability |

**Who feels it (summary):** engineering leaders (defensible ROI), AI/ML engineers (trial-and-error), platform teams (guardrails), finance (TCO and forecast).

---

## 3. Product vision & positioning

- **Vision:** Be the place where enterprises **compare, evaluate, monitor, and govern** LLM choices—with decisions tied to **evidence**, not anecdotes.
- **Positioning:** Decision platform, not a single-model wrapper: **neutral scoring**, **continuous registry**, **drift-aware** operations, and **exportable** rationale for leadership and auditors.

---

## 4. In-product personas (who uses the app)

Roles below map to RBAC and primary workflows. Full behavior: [`personas.md`](../00-product/personas.md).

| Persona | Role | Primary job in WiseStackAI |
|---------|------|----------------------------|
| **Superadmin** | Platform operator (WiseStackAI) | Tenants, global registry, system health, **Platform Ops** (eval/synthesis/Quick Compare jobs and the job queue), cross-org billing admin |
| **Org Admin** | Customer org administrator | Users, teams, billing/SSO (where applicable), org settings |
| **Engineering Leader** | CTO / VP Eng / Head of AI | Executive visibility, approve high-stakes recommendations, exports |
| **AI/ML Engineer** | IC / data scientist | Presets, golden datasets, benchmarks, analysis, traces |
| **Platform Lead** | Platform / MLOps | Policies, guardrails, drift config, org-wide oversight |
| **Finance User** | FinOps / procurement | TCO views, forecasts, financial exports (tier-dependent) |

**Buyer / economic personas (GTM context):** For budget ownership and deal dynamics (Strategic Technologist, Practitioner, Guardian, Optimizer, Risk Officer), see [`personas-for-marketing.md`](../00-product/personas-for-marketing.md).

---

## 5. Scope: tiered releases

Capabilities roll out in **four tiers**. Canonical user stories and UC IDs: [`user-stories-by-module.md`](../00-product/user-stories-by-module.md); system bootstrap (SYS-*): [`system-use-cases.md`](../00-product/system-use-cases.md).

### Tier 0 — Platform foundation

Internal and system prerequisites: tenant provisioning, global model registry curation, platform health, **Platform Ops** (cross-tenant eval runs, synthesis jobs, Quick Compare jobs, the job queue, registry refresh), billing administration, **SYS-1–SYS-12** (schema, RBAC seed, registry seed, org/team/invite/project lifecycle, system config, billing tiers, API keys, audit infrastructure). **Not** end-user “features” in the marketing sense; **required** for all higher tiers.

### Tier 1 — Team plan (MVP)

**Problems emphasized:** P1, P2.  
**Core outcomes:** Onboarding; **scenario-based model discovery**; **scenario presets**; candidate **model selections**; **multi-dimensional analysis**; **three-tier recommendations**; **golden datasets** (upload, sample catalog, or **golden synthesis** from documents/contexts); **custom benchmark**; final model selection per scenario; **share/export results**; **decision history**; org **user/role** management.

### Tier 2 — Platform / FinOps

**Problems emphasized:** P4, P2 (via drift). **Prerequisite:** Tier 1.  
**Core outcomes:** **TCO dashboard**; **cost simulation/forecasting**; **cost guardrails**; scheduled **drift/new-model watch** and alerts for selected benchmarks/final scenario models; **financial report export**; **multi-scenario presets**; **purchase/upgrade** flows (paid plans, credits, subscription management, optional drift add-on — **UC-P.1–UC-P.5**).

### Tier 3 — Enterprise governance

**Problems emphasized:** P3, P5. **Prerequisite:** Tier 1 + Tier 2 (including **UC-P.1–UC-P.5**).  
**Core outcomes:** **Compliance policies**; **compliance dashboard**; **audit-ready reports**; **governance audit trail**; **data residency** filtering; **SSO/SAML**; **RBAC** depth; **integration channels** (e.g. API keys, webhooks, notifications). Detail: [user-stories-by-module.md](../00-product/user-stories-by-module.md) §13–§15.

---

## 6. Core product capabilities (requirements themes)

These themes cut across tiers; implementation is gated by tier and feature flags (see [system-use-cases.md](../00-product/system-use-cases.md) and [user-stories-by-module.md](../00-product/user-stories-by-module.md)).

1. **Continuous model registry** — Providers and models with pricing, capabilities, benchmarks, compliance metadata; kept current for trustworthy recommendations.
2. **Scenario presets & matching** — Encode an application scenario once; get an initial answer with limited input and improve ranking as more data is added.
3. **Candidate model selection & final model list** — Let users select models for a scenario, evaluate those candidates, and promote recommended models into the final scenario list.
4. **Benchmark on golden data** — Application-specific signal instead of generic benchmarks alone; if no model selection exists, benchmarks can run on all models matching the scenario preset.
5. **Golden synthesis** — Generate draft goldens from uploaded documents or pasted context groups, human-review, then commit as a versioned dataset (**UC-1.12**). Detail: [`golden-synthesis.md`](../00-product/golden-synthesis.md).
6. **Multi-dimensional analysis & three-tier recommendations** — Explicit trade-offs (performance, budget, balanced).
7. **Decision history & reporting** — Shareable outputs and traceability for leaders and cross-team learning.
8. **Platform Ops (Superadmin)** — Cross-tenant job visibility for evals, synthesis, Quick Compare, the job queue, and registry refresh (**UC-0.6**). Detail: [`platform-ops.md`](../00-product/platform-ops.md).
9. **FinOps (Tier 2+)** — TCO visibility, simulation, guardrails, economic drift, CFO-ready exports.
10. **Governance (Tier 3)** — Policy-driven controls, dashboards, audit trails, residency, SSO/RBAC, integrations.

Non-functional expectations called out in platform specs include **multi-tenant isolation**, **immutable audit logging** for governed actions, and **idempotent** bootstrap/migrations.

### 6.1 Browse models by task

The Model Registry and benchmark model picker let users filter models by the work they need to do. A category click immediately shows offerings that match any task in that category. Selecting a task narrows the results further. Task discovery works alongside search and existing filters, and models can appear in multiple categories.

1. **Search & RAG** — semantic search with embeddings, reranking, and answers grounded in retrieved sources.
2. **Chat & Text Generation** — chat, writing, summarization, and translation.
3. **Classification & Extraction** — text classification, entity extraction, and structured data extraction.
4. **Document Processing** — OCR, PDF parsing, table extraction, and field extraction from documents.
5. **Coding & Agents** — code generation, SQL generation, and tool calling.
6. **Image & Video** — image and video analysis, generation, and editing.
7. **Speech & Audio** — transcription, speech generation, and spoken translation.
8. **Safety & Privacy** — moderation, prompt screening, and personal information detection or redaction.

Classification & Extraction includes a Structured text output filter for general-purpose models that can produce structured responses. Document Processing includes a Read documents filter for offerings that accept document input and return text. Dedicated task filters such as OCR and entity extraction require explicit capability evidence.

Search & RAG exposes Embeddings, Reranking, and Grounded Q&A as distinct task filters. Grounded Q&A requires an explicit capability indicating that the offering supports answering from supplied sources. The catalog uses a match to indicate compatibility; users can evaluate quality on their own examples.

Superadmins manage discovery categories globally. They can edit labels, descriptions, display order, publication status, and task mappings. Each task has one or more alternative rules. Every capability in a rule must be present on the same provider offering, and any matching rule qualifies the offering. Admins can preview matching offerings, the matching capabilities, and additions or removals before saving. Changes are audited. Published mappings apply to new offerings as their registry capabilities become available.

---

## 7. Success measures (directional)

Metrics should be validated with product analytics and customer research; targets below align with [`problem.md`](../00-product/problem.md) and tier intent.

| Theme | Indicator examples |
|-------|-------------------|
| Speed | Reduction in time from “new scenario” to model selection/final decision vs. baseline research |
| Cost | Identified savings or avoidance from better model fit; forecast accuracy (FinOps) |
| Risk | Compliance filtering coverage; audit completeness for reviewed decisions |
| Adoption | Active scenario presets, model selections, benchmarks, golden datasets (upload and synthesis commits), final model lists, and returning use (not one-off) |
| Continuity | Watches configured, drift/new-model alerts acknowledged, and follow-up benchmarks when relevant |

---

## 8. Dependencies & traceability

- **Problem ↔ solution:** [`problem.md`](../00-product/problem.md)  
- **Roles & permissions:** [`personas.md`](../00-product/personas.md)  
- **User stories & UC/SYS IDs:** [`user-stories-by-module.md`](../00-product/user-stories-by-module.md)  
- **System use cases (SYS-1–SYS-12):** [`system-use-cases.md`](../00-product/system-use-cases.md)  
- **E2E scenario IDs (F-n):** [`e2e-test-scenarios.md`](../00-product/e2e-test-scenarios.md)  
- **Golden synthesis:** [`golden-synthesis.md`](../00-product/golden-synthesis.md)  
- **Platform Ops:** [`platform-ops.md`](../00-product/platform-ops.md)

---

## 9. Document control

| Version | Date | Notes |
|---------|------|--------|
| 1.1 | 2026-09-20 | Golden synthesis (UC-1.12) and Platform Ops (UC-0.6) added to capability themes. |
| 1.0 | 2025-03-24 | Initial PRD from `00-product` sources (excludes `archive/`). |

When problem statements, personas, or tier boundaries change, **update the canonical files in `docs/00-product/` first**, then refresh this summary.
