# PRD 3.0 — Gap Review and Rollout Plan

> **Status on 2026-12-13.** This review is kept as written; much of it is now built. Current status per story: [user-stories-by-module.md](user-stories-by-module.md); current gaps: [PRD v3 §2](product-requirements-document-v3.md#2-gaps).
> - **Removed since this review (2026-12-29):** compliance policies and project compliance filters, because a model isn't compliant by itself (UC-3.10 in [PRD v3](product-requirements-document-v3.md)).
> - **Built since this review:** decision approval (proposed → approved / rejected / changes requested / withdrawn, approver settings, no self-approval by default) and comments (`pages/api/orgs/[orgId]/decisions/`); org audit export (`pages/api/orgs/[orgId]/audit/export.ts`); invite email and resend (`pages/api/orgs/[orgId]/invites/[inviteId]/resend.ts`); notification recipients, preferences and email; webhook retries in the maintenance pass ([`docs/03-modules/webhook.md`](../03-modules/webhook.md)); personal-data scan for datasets and synthesis (`lib/features/golden-datasets/workflows/datasets/pii-scan.ts`); project owner; next-step checklist; account restore (`pages/api/account/restore.ts`); decision brief as Markdown or JSON.
> - **Already built when this was written, now confirmed:** drift scanner ([`docs/features/drift.md`](../features/drift.md)), reports as JSON/CSV snapshots.
> - **Still open:** org provider connections (G8), credit caps, PDF output, SSO/SAML, custom roles, CI gate, exceptions, templates, retention, quality score, delta report.
>
> **Note (2026-12-12):** Written when jobs ran in the Python execution plane, which was removed on 2026-12-11. Jobs now run in the TypeScript worker from the MongoDB `jobQueue` collection; the text below is kept as it was decided.

**Date:** 2026-11-28 | **Reviews:** [`product-requirements-document-v3.md`](./product-requirements-document-v3.md) | **Basis:** code on `main` at `b6929ce`, plus `docs/03-modules/`, `docs/features/`, `docs/production-readiness.md`

This review has three parts. §1 checks the PRD's current-state claims against the code. §2 lists what the PRD is missing. §3 is a phased rollout plan.

---

## 1. Current state: the PRD understates what is built

Several gaps the PRD lists as "Planned" or "Not modeled" already have working code. Most of it arrived in recent commits and the module docs were not updated (`main-modules-summary.md` and `unimplemented-modules.md` still mark Compliance, Notification, Report and Webhook as Planned). Planning from the PRD as written would rebuild existing code.

| Gap | PRD says | What the code has | What is actually left |
| --- | --- | --- | --- |
| G1 Approval | Not modeled | **Benchmark baselines** with `approvedBy`, `approvalReason` and metric gates (`benchmark-governance.schema.ts`). ApprovedModel selection records `acceptedBy`. `DecisionHistoryService` and `/api/orgs/:orgId/decisions`. Cost-guardrail overrides need a reason and are audited. | A Draft → Proposed → Approved state machine, approver config, a ban on self-approval, and **a single approval concept** (baseline approval and decision approval are separate today). |
| G2 Compliance | Planned | `compliance` module (repository, service, `policy-evaluator`), CRUD routes under `/compliance/policies`, enforced in **preset recommendation matching**. | Enforcement in Quick Compare, Compare, Collections, benchmark shortlists and drift proposals. Exceptions (UC-3.11). Scoping by team or template. |
| G3 Reports | Planned | `report` module: immutable org-scoped snapshots for cost planning, decision audit and compliance conformity, with JSON/CSV export and audit logging, behind `enableEnterpriseReports`. | PDF, the per-workspace decision brief, async generation, schedules, exception and financial registers. |
| G4 Org audit | Gap | `GET /api/orgs/:orgId/audit` with filters for action, actor, resource type and date range, plus pagination, under `audit.read`. | Export (the `audit.export` permission exists but no route uses it), a UI, a workspace filter, and redaction of before/after payloads. |
| G5 Notifications / webhooks | Planned | `webhook` module: HMAC signing, SSRF-safe URL validation, delivery log, idempotency keys, a `slack_incoming` kind. `NotificationService` writes in-app rows and calls webhooks. Dashboard notifications panel. | **In-app notifications go to every org member**, with no recipient targeting or preferences. No email or Teams. Event types cover only drift and benchmark. |
| G6 Invites | Partial | Token invites with TTL. | No email sending found in `invite.service.ts`. Confirmed gap. |
| G7 Drift | "Scanner does not exist" | `drift-scanner.ts` (344 lines), `drift-scheduler.ts`, a functional re-benchmark runner and a credit budget. Alert types: economic, pricing, capability, deprecation, terms, new_model. Runs after registry refresh and on daily or weekly schedules. | A **quality-regression** signal from scheduled goldens, the delta report, the Switch / Keep / Snooze response, and snooze dates. |
| G8 BYO provider | Not supported | `admin/provider-connections` exists but is **superadmin-only and serves model ingestion**. Execution Plane inference goes through `openrouter_chat.py`. | The PRD is right. Org-scoped connections, credentials scoped per job, and a non-OpenRouter transport (Azure, Bedrock, Vertex, OpenAI-compatible). |
| UC-1.21 Budgets | — | FinOps guardrails at org, team and workspace scope, based on *projected USD*, warning first, with overrides. Drift credit budget. | Hard **credit** caps per team and workspace on benchmark, synthesis and matcher spend, and a cap-increase request. |
| UC-1.23 Retention | — | `BenchmarkDataPolicy` (retentionDays, redactRawOutputs, exportRawOutputs). Audit-log retention by plan, in weeks. | Retention for datasets, source documents and synthesis drafts, plus dependency protection for approved decisions. |
| UC-2.16 Portfolio | — | `/app/planning` portfolio planning: per-project projected cost and cheaper alternatives. | Approval state, drift status, staleness, owner and quality columns, plus filters and export. Extend this page instead of adding a new one. |
| UC-2.17 CI gate | — | Metric gates with severity and slice filters. `benchmark.gate_failed` webhook. | **API keys scoped to a workspace** (scope today is only `system` or `organization`), a run-with-candidate-config endpoint, a pass/fail response, and CI examples. |
| UC-3.15 SSO | Planned | `enableSsoSaml` flag in the org plan defaults. | Everything else. |
| UC-1.22 PII | — | Nothing found. | All of it. |

**Effect on priority.** Drift (WF-3) is about 60% built, so its remaining cost is low. BYO provider is now the largest and riskiest item: it needs a new Execution Plane transport, secret handling and a security review. The schedule in §3 reflects this.

### 1.1 Story ID overlaps

The new IDs duplicate existing stories in `user-stories-by-module.md`. **Extend these stories in place** instead of adding new IDs:

| PRD 3.0 story | Existing story to extend |
| --- | --- |
| UC-3.10 Compliance policies | UC-3.1 Configure Compliance Policies, UC-3.5 Data Residency, UC-3.2 Compliance Dashboard |
| UC-3.13 Governance reports | UC-3.3 Audit-Ready Reports, UC-2.6 Financial Reports |
| UC-1.20 Decision brief | UC-1.8 Share and Export Benchmark Results |
| UC-2.10 / 2.13 Drift scanner and response | UC-2.5 Receive and Act on Drift Alert |
| UC-2.11 / 3.14 Notifications and webhooks | UC-3.8 Configure Integration Channels |

The other proposed IDs (UC-0.8–0.10, UC-1.15–1.19, 1.21–1.24, UC-2.12, 2.14–2.17, UC-3.11, 3.12, 3.15, 3.16) do not clash, but they should be checked once more before merging.

---

## 2. What the PRD is missing

These are ranked by how likely each is to block an enterprise deal or a pilot.

### 2.1 Pilot blockers

1. **Release readiness is not in the PRD.** `production-readiness.md` lists open items: no CI for web type checking, build, Vitest or Playwright; a schema checksum mismatch in `contracts/`; no public liveness or readiness endpoint; no staging acceptance checklist; no backup or rollback rehearsal. Enterprise pilots run in production, so this work has to come first. **Add as WF-0 / UC-0.11 "Release gate and staging acceptance".**
2. **Trust package for WiseStackAI itself.** The PRD covers the compliance of the *models*, not of the *platform*. Buyers will ask for: a subprocessor list (OpenRouter and every LLM provider receive customer prompts and goldens), a DPA, where WiseStackAI's own data is stored (an EU hosting option), encryption at rest, a pen test, and answers to the standard security questionnaire. Add a non-functional requirements section (§2.4) and track it as a workstream.
3. **SCIM user provisioning (and deprovisioning).** SSO without SCIM leaves accounts active after people leave. Procurement checklists usually require both. Add it to UC-3.15 or as UC-3.17.
4. **Audit retention vs. audit evidence.** Audit logs expire on a plan-based schedule (`auditLogRetentionWeeks`). Auditors usually need 1–7 years, plus legal hold. Add an enterprise retention floor and legal hold to UC-3.12. Purges must leave a tombstone record.

### 2.2 Gaps inside the PRD's own workflows

5. **Workspace ownership is assumed but not modeled.** The PRD routes alerts, approvals and savings proposals to "the workspace owner," but workspaces only record a creator. Add an explicit `ownerId`, transfer of ownership, and reassignment when a member is removed. Without this, production decisions are left with no owner. This blocks notifications, WF-3, WF-4 and WF-6.
6. **Notification recipients.** Today `NotificationService.publish` sends to every org member. UC-2.11 needs a recipient resolver (owner, approvers, watchers, @mentions, role-based) before any new event types are added. Otherwise WF-3 and approvals will flood every user.
7. **Production signals.** "Actual monthly cost" (UC-2.16) and "quality drift" in production cannot come from catalog scans and goldens alone. Add **UC-2.18 "Import production usage and samples"**: ingest spend and token mix from provider billing exports or LLM gateways (LiteLLM, Portkey, Helicone, OTel GenAI traces), and optionally sample production traffic for online scoring. Until this exists, the PRD should label those columns "projected only." *Partly built (December 2026): a project's volume and token mix can come from typed totals or a provider's usage CSV. Gateways, billing amounts and sampled traffic are not built.*
8. **Benchmark rigor for deltas.** WF-3, WF-4 and the CI gate all rely on a "significant delta," and the PRD never defines it. Add: confidence intervals or a paired significance test across golden rows, a minimum sample size, repeat runs for non-deterministic models, pinned temperature, seed and model version, and judge-model controls (no same-family judging, periodic agreement checks against human labels). Without these, Switch decisions and CI failures will be disputed.
9. **The decision is about a configuration, not just a model.** A production choice is model + parameters + prompt version + provider connection (+ tools and retrieval settings). Decisions, CI runs and re-benchmarks should store and compare that whole tuple. Otherwise a "Keep" decision cannot be reproduced.
10. **Migrating existing decisions.** Workspaces with a `validatedSelection` from before approvals must land in a defined state (for example "Approved (legacy)," with no approver) so the portfolio and registers are not empty or misleading on launch day.
11. **One permission and flag inventory.** §9 proposes new flags while `enableEnterpriseReports` and `enableSsoSaml` already exist, and it proposes `decision.*` while baseline approval uses benchmark permissions. Reconcile into one table in `rbac.schema.ts` and `system-config`, and seed role mappings with a migration (as migration 024 did for reports).

### 2.3 Gaps that widen the market

12. **AI-system register / AI governance frameworks.** The compliance module design already names the EU AI Act, NIST AI RMF and ISO/IEC 42001, but the PRD stops at HIPAA, GDPR and SOC 2. A risk classification per workspace (for example the EU AI Act risk tier and intended use) would turn the portfolio dashboard into an **AI system inventory**, which compliance teams increasingly have to maintain. This is low cost because it reuses the portfolio and reports.
13. **Customer-hosted execution.** Some regulated buyers will not send goldens to a SaaS execution plane, even with BYO keys. Offer a customer-run Execution Plane agent that reports results back over the existing callback contract. The plane is already stateless, which helps. Mark as Later or by customer request.
14. **Human preference review.** Side-by-side blind review of model outputs by domain experts, stored as benchmark evidence. This is often what convinces a business approver more than automated metrics.
15. **API, MCP and A2A coverage for new modules.** External agent access exists (`06-external-agent-access.md`). Each new module (decisions, alerts, portfolio, reports) should state its REST/MCP exposure and add an OpenAPI entry, so the CI gate and integrations do not become separate one-off APIs.
16. **Instrumenting the success measures.** §10 measures need product analytics events (workspace created from template, decision approved, alert acknowledged with SLA timing). Define the event schema with each feature, not afterwards.
17. **Commercial operations for enterprise.** Invoiced or PO billing, annual contracts, seat counts, and custom credit grants alongside Stripe self-serve. Also support contacts and a status page (the readiness doc mentions both).

### 2.4 Proposed non-functional requirements section (new §8.1)

| Area | Requirement |
| --- | --- |
| Security | Encryption at rest for secrets (KMS envelope); credentials scoped per job with a TTL under 1 hour in the Execution Plane; secret scanning in logs and traces; annual pen test. |
| Availability | Defined SLO for the Control Plane and job completion; status page; jobs that recover after restart (readiness doc item 3). |
| Data | Platform hosting region choice (US/EU); org data export and full deletion within N days; subprocessor list. |
| Performance | Portfolio and audit list p95 under 1 s at 10k workspaces / 1M audit rows (indexes on `organizationId` + filter fields). |
| Accessibility | WCAG 2.1 AA on main journeys (WF-1 screens). |
| Observability | Run IDs correlated across both planes; alerts for stuck jobs, provider failures and webhook retries. |

---

## 3. Rollout plan

### 3.1 Principles

- **Finish before starting.** Complete the partial modules (drift, webhooks, reports, compliance, audit) before starting new modules. Most of the "Now" scope is completion work.
- **Every capability ships behind an org feature flag**, first to design-partner orgs, then to all Enterprise-plan orgs, then on by default where it fits.
- **Shared foundations first.** Five foundations unblock most stories: workspace owner, notification recipients, the decisions collection, credit estimates and caps, and workspace-scoped API keys.
- Each phase ends with an exit review against its criteria, the docs updates from PRD §11, and new E2E scenarios.

### 3.2 Dependency map

```
Phase 0 foundations
 ├─ Workspace owner ──────────────┬─> Notifications targeting ─> Approvals, Drift response, Savings, Portfolio
 ├─ Decisions collection ─────────┼─> Approvals ─> Decision brief, Registers, Portfolio, Switch flow
 ├─ Credit estimate + caps ───────┴─> Scheduled re-eval, Savings review, CI gate
 ├─ Release gate (CI/staging) ───────> everything
 └─ Secrets/KMS design + review ─────> BYO provider ─> TCO price overrides, Re-eval on prod connection
Compliance enforcement everywhere ──> Exceptions ─> Exception register
Workspace-scoped API keys ──────────> CI gate
```

### 3.3 Phases

Durations assume one product squad (about 4–5 engineers across both planes) and are relative. Adjust them once the team size is known.

#### Phase 0 — Foundations and release gate (weeks 1–3)

| Item | Notes |
| --- | --- |
| Reconcile docs with code (§1); merge stories into existing IDs (§1.1) | Update `main-modules-summary.md` and `unimplemented-modules.md` |
| Release gate: web CI (typecheck, build, Vitest, Playwright smoke), fix schema checksum mismatch, liveness/readiness endpoints, staging checklist | Readiness doc items 2–4 |
| `ownerId` on workspaces + transfer + reassignment when a member is removed | Migration: owner = creator |
| `decisions` collection design (dedicated, as the PRD recommends) and **unify baseline approval with decision approval** | Includes the legacy-state migration (§2.2 #10) |
| Notification recipient resolver + per-user preferences schema | Replaces org-wide fan-out |
| Single permission and flag inventory + seed migration | §2.2 #11 |
| Security design for org provider credentials (KMS, per-job credentials, rotation) | Starts the review early so it does not block Phase 2 |

**Exit:** CI green on both planes; staging checklist signed; docs reflect the code.

#### Phase 1 — Pilot-ready governance (weeks 4–9) — PRD "Now"

| Story | Build on |
| --- | --- |
| UC-0.10 Invite email send / resend / revoke / status | Invites module + transactional email provider |
| UC-1.18 Approval workflow (Draft → Proposed → Approved / Changes requested / Rejected), no self-approval option | Decisions collection, recipient resolver |
| UC-1.19 Comments (minimal: threaded on decision, resolve, @mention) | Can trail approvals by 1–2 weeks |
| UC-1.20 Decision brief (Markdown/JSON first, then PDF) | Report module snapshots; extends UC-1.8 |
| UC-3.12 Audit export (CSV/JSON) + audit UI + payload redaction + enterprise retention floor / legal hold | Existing org audit route |
| UC-1.15 "What next" panel | Read-only derivation from existing workspace stages |
| UC-1.22 PII scan v1 (pattern + NER detection on upload, sample copy and synthesis input; mask / exclude / acknowledge) | Runs as an Execution Plane job; status on dataset version |
| Email channel for notifications (approval requested/decided) | Same provider as invites |

**Exit:** 2–3 design partners complete WF-1 end to end (without BYO) and export a brief. Security questionnaire answered. Trust-package draft (subprocessors, DPA) available.

#### Phase 2 — Continuous value (weeks 10–17) — PRD "Next"

| Story | Build on |
| --- | --- |
| UC-2.12 Scheduled re-benchmark on pinned goldens + **quality-regression** alert type | Drift functional runner, drift scheduler |
| UC-2.13 Delta report + Switch / Keep / Snooze, with Switch going through approvals | Decisions; brief format |
| Benchmark rigor (§2.2 #8): CIs / paired test, pinned params, judge controls | Needed before regression alerts go live |
| UC-2.11 Slack (upgrade `slack_incoming` to app/OAuth) + Microsoft Teams + mute rules + mandatory events | Webhook + notification modules |
| UC-1.21 Credit estimates on every run + hard caps per team/workspace + cap-increase request | Existing matcher estimate, FinOps guardrails |
| UC-0.8 BYO provider connections (Azure OpenAI and OpenAI-compatible first; Bedrock and Vertex next) | Phase 0 security design; new EP transport alongside `openrouter_chat.py` |
| UC-0.9 "Run through" selector in Quick Compare and benchmarks; connection stored on run | UC-0.8 |
| UC-1.17 Workspace templates (3 starters + org-authored) | Prompts / collections visibility model |
| Decision stores full config tuple (§2.2 #9) | Decisions collection |

**Exit:** WF-3 runs unattended for a design partner for 4 weeks. At least one partner runs benchmarks through its own Azure/OpenAI-compatible connection. Alert acknowledgement SLA is being measured.

#### Phase 3 — Expand buyers (weeks 18–28) — PRD "Later"

| Story | Build on |
| --- | --- |
| UC-3.10 Compliance enforcement in Quick Compare, Compare, Collections, shortlists and drift; team/template scope; "blocked by policy" UX | Existing `policy-evaluator` |
| UC-3.11 Policy exceptions (time-boxed, reminders, expiry) | Approvals engine (reuse states) |
| UC-2.14 TCO inputs + org price overrides (effective-dated) | FinOps workload profiles |
| UC-2.15 Savings review + proposals → Switch | Re-eval, caps, approvals |
| UC-2.16 Portfolio: extend `/app/planning` with approval, drift, staleness, owner and quality columns + export; optional AI-system-register fields (§2.3 #12) | Existing portfolio service |
| UC-2.17 CI gate: workspace-scoped API keys, run/poll/callback endpoints, pass/fail response, GitHub Actions + GitLab examples | Existing metric gates and `benchmark.gate_failed` |
| UC-3.14 Webhook event expansion (decision, exception, budget, CI) + auto-disable after repeated failure | Webhook module |
| UC-3.13 Scheduled governance reports (decision / exception registers, PDF) | Report module + async generation |
| UC-1.23 Dataset retention, UC-1.24 Dataset quality score | Dataset module |

**Exit:** WF-2, WF-4, WF-5 and WF-6 pass E2E. One customer gates releases with the CI gate in production.

#### Pulled forward per deal (any phase)

UC-3.15 SSO/SAML + **SCIM**, UC-3.16 custom roles (with Approver and Security Reviewer templates). Better Auth support decides the effort. Spike it in Phase 0 so the cost is known before procurement asks.

#### Later / on request

UC-2.18 production usage import, customer-hosted Execution Plane, human preference review, EU hosting region.

### 3.4 Release mechanics

| Stage | Who | Gate to next |
| --- | --- | --- |
| Internal (flag on for internal org) | Team | E2E scenario green in staging |
| Design partners (2–3 orgs) | Product + CS | Partner feedback logged; no Sev-1/2 for 2 weeks |
| Enterprise GA (flag default on for Enterprise plan) | All Enterprise orgs | Docs, pricing/credits, support runbook updated |
| Default on (where tier-appropriate) | Team / Platform plans | Success metric moving in the target direction (PRD §10) |

### 3.5 Top risks for the rollout

| Risk | Mitigation |
| --- | --- |
| BYO credential handling delays Phase 2 | Start the security design in Phase 0; ship OpenAI-compatible first |
| Regression alerts are noisy and erode trust | Ship the statistical rigor work before alerts; require severity and per-workspace signal selection |
| Two approval concepts confuse users | Unify in Phase 0 before UC-1.18 UI work |
| Notification flood (today's org-wide fan-out) | Recipient resolver in Phase 0 is a hard prerequisite |
| Docs keep drifting from code | Make the module-status table part of each phase exit review |

---

## 4. Recommended edits to PRD 3.0

1. Replace §2.2's "Current status" column with the "What is actually left" column from §1.
2. Change §7 IDs to extend existing stories (§1.1).
3. Add UC-0.11 (release gate), UC-2.18 (production usage import) and SCIM under UC-3.15. Add workspace ownership to UC-1.18 and the notification recipient resolver to UC-2.11.
4. Add the non-functional requirements section (§2.4) and the trust-package workstream.
5. Revise §6: drift is mostly built, so pair it with approvals as the first investment. BYO provider stays in "Next" but its security design starts now.
