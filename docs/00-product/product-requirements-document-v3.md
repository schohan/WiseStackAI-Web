# WiseStackAI — Product Requirements Document

**Version:** 3.1 | **Date:** 2026-12-13 | **Supersedes:** PRD 2.x ([archive](../archive/requirements/prd-2.x/product-requirements-document.md))

This PRD states where the product is going: the enterprise workflows, the principles, and the requirements for what is not built yet. Built stories and their status live in [user-stories-by-module.md](user-stories-by-module.md); this file does not repeat them. The problem is in [problem.md](problem.md), personas in [personas.md](personas.md).

---

## 1. Summary

WiseStackAI supports the loop **project → Quick Compare shortlist → golden dataset (upload, sample or synthesis) → benchmark → three-tier recommendation → approved decision → drift watch**, with the registry, Compare, model collections, model scoring and prompts alongside.

Enterprise teams keep a tool like this when they can (a) test against the providers they actually pay for, (b) get a decision approved and defended, (c) keep it current without manual work, and (d) show leaders and auditors what is in production.

**Goal of 3.x:** move from a one-time selection tool to a governed decision system: selection, approval, monitoring, re-testing, cost review and audit in one place.

---

## 2. Gaps

Checked against the code on 2026-12-13. The original 2026-11-28 table is kept, with history, in [prd-v3-gap-review-and-rollout-plan.md](prd-v3-gap-review-and-rollout-plan.md).

| # | Gap | Status | What is left |
| --- | --- | --- | --- |
| G1 | Decision approval | Built | Approval of benchmark baselines and of decisions are still two concepts |
| G2 | Compliance policies | Built | Policy exceptions (UC-3.11); team or template scope |
| G3 | Reports and exports | Partial | PDF, scheduled reports, exception and financial registers |
| G4 | Org audit list and export | Built | — |
| G5 | Notifications and webhooks | Built (in-app, email, signed webhooks with retries) | Microsoft Teams, Slack app |
| G6 | Invite email | Built (send, resend, revoke, status) | — |
| G7 | Drift scanner | Built (behind the `enableDriftMonitoring` release flag) | Quality-regression signal, delta report, Switch / Keep / Snooze (UC-2.13) |
| G8 | Testing through the org's own provider accounts | Not built | UC-0.8, UC-0.9. Provider connections today are platform-wide, managed by superadmins |
| G9 | Connected navigation | Partial | Journey strip; Compare and collections → project shortlist |
| — | PII scan, account restore, seat and project limits | Built | — |

---

## 3. Principles

1. **Evidence over anecdote.** Every decision links to runs, datasets, thresholds and approvers.
2. **Test what you will run.** Benchmarks use the org's real providers and prices.
3. **Decisions are never done.** Production choices are monitored and re-checked.
4. **Guide, don't gate (until policy says gate).** The product shows the next step; hard blocks come only from org policy.
5. **Sensitive data is first-class.** Datasets have personal-data controls, retention and quality signals.
6. **Existing boundaries hold.** MongoDB is the one store for records, results and the job queue; the web app owns auth and billing; workers keep no state of their own; every tenant query includes `organizationId`; queued jobs carry ids, never secrets.

---

## 4. Workflows

Each workflow lists its steps and the stories that deliver it. Status per story: [user-stories-by-module.md](user-stories-by-module.md).

### WF-1 — New use case to approved model in days (flagship)

1. Create a project (from a template, once UC-1.17 exists).
2. Run Quick Compare on a real prompt to get a shortlist.
3. Draft a golden dataset from the team's documents; scan for personal data; review and save.
4. Benchmark the shortlist (through the org's provider accounts, once UC-0.9 exists).
5. Review Performance / Budget / Balanced; discuss in comments.
6. Propose; an approver approves; the model becomes the approved model and drift watch can start.
7. Export the decision brief.

**Stories:** UC-1.15, 1.16, 1.17, 1.18, 1.19, 1.20, 1.21, 1.22, 1.24, 0.8, 0.9.

### WF-2 — Governed model approval

1. A Platform Lead sets compliance policies (frameworks, regions).
2. Projects, Quick Compare, benchmarks and drift filter to allowed models.
3. A user who needs a blocked model files an exception; an approver grants (time-boxed) or denies it.
4. Every decision and exception can be exported for auditors.

**Stories:** UC-3.10, 3.11, 3.12, 3.13, 1.18, 1.20.

### WF-3 — New-model and regression response

1. A new matching model appears, a price changes, or quality drifts.
2. The owner is notified (in-app, email, webhook).
3. The stored golden dataset is re-run on the approved model and the new candidate.
4. The owner gets a delta report (quality, cost, latency) and chooses Switch, Keep or Snooze; the choice is logged.

**Stories:** UC-2.10, 2.11, 2.12, 2.13, 1.18.

### WF-4 — Cost review (FinOps)

1. Finance or a Platform Lead picks the highest-spend projects.
2. The approved model is run against cheaper candidates on the same goldens.
3. A savings proposal shows savings next to the quality change, using the org's prices and volumes.
4. The owner approves or rejects; approval becomes a Switch decision.

**Stories:** UC-2.14, 2.15, 2.16, 0.8, 1.18, 1.21.

### WF-5 — Prompt and model change gate (CI)

1. A pipeline calls the API when a prompt or model config changes.
2. A benchmark runs on the project's golden dataset with the saved prompt.
3. The build passes or fails against the project's thresholds; the result is posted back and linked to the decision record.

**Stories:** UC-2.17, 3.14, 1.21, 1.24.

### WF-6 — Executive portfolio view

1. One view lists every approved model with owner, last-evaluated date, drift status, monthly cost and approval state.
2. Leaders filter by team, stale, over budget or drifting, and open or export any row.

**Stories:** UC-2.16, 1.18, 2.10.

---

## 5. Priority

| Priority | Focus | Stories |
| --- | --- | --- |
| **Next** | Finish drift response (delta report, Switch / Keep / Snooze, regression signal); org provider connections | UC-2.12, 2.13, 0.8, 0.9 |
| **Then** | Credit caps, decision brief PDF, project templates, dataset quality score | UC-1.21, 1.20, 1.17, 1.24 |
| **Later** | Policy exceptions, savings review, portfolio, CI gate, scheduled reports, retention | UC-3.11, 2.14, 2.15, 2.16, 2.17, 3.13, 1.23 |
| **Per deal** | SSO/SAML (with SCIM), custom roles | UC-3.15, 3.16 |

---

## 6. Requirements not yet met

Only stories that are partial or not built. Built stories are in [user-stories-by-module.md](user-stories-by-module.md); module behavior is in [`docs/features/`](../features/README.md) and [`docs/03-modules/`](../03-modules/).

### UC-0.8 — Connect organization provider accounts (Not built)
**As an** Org Admin, **I want** to connect our own provider accounts and endpoints (Azure OpenAI, AWS Bedrock, Google Vertex, OpenAI-compatible), **so that** tests and cost match what we run and pay for.
- Add, test, rotate and remove a connection per provider, scoped to the org (optionally to teams).
- Secrets encrypted at rest, never returned to the client, never logged or queued; the worker resolves them per call.
- A failed connection test gives a clear reason and the connection is not used.
- Each connection maps deployments to registry model ids.
- Changes are audit-logged. See [`docs/03-modules/provider-connections.md`](../03-modules/provider-connections.md).

### UC-0.9 — Run through organization connections (Not built)
**As an** AI/ML Engineer, **I want** to choose whether a Quick Compare or benchmark runs through the platform default or an org connection, **so that** results match production.
- A "Run through" choice lists only active connections that cover the selected models.
- The run records the connection; credit estimates separate platform-billed and customer-billed runs.
- A connection failure mid-run reports per-model errors and keeps partial results.

### UC-1.16 — Connected navigation (Partial)
Left: one-click add from Compare and collections to a project shortlist; a journey strip in the project; datasets and prompts opened from a project return to it.

### UC-1.17 — Project templates (Not built)
**As an** Engineering Leader or Platform Lead, **I want** templates by department, **so that** teams start from proven setups.
- A template bundles scenario, starter prompts, dataset format, compliance defaults, benchmark thresholds and optional collections.
- Starter templates ship; admins create, version and share their own (`private` | `team` | `org`).
- Creating a project from a template copies values; templates can require policies (for example a clean scan before benchmark).

### UC-1.20 — Decision brief (Partial)
Left: PDF output. Markdown and JSON briefs exist.

### UC-1.21 — Benchmark budget caps (Partial)
Left: monthly credit caps per team and per project with a warning threshold; runs that would exceed a cap are blocked with a reason and a request-increase option; usage by team and project.

### UC-1.23 — Dataset retention (Not built)
**As an** Org Admin, **I want** retention rules for datasets, source documents, drafts and run outputs, **so that** we meet internal data policy.
- Org setting with optional per-dataset override; items near expiry are flagged; expiry deletes or anonymizes and leaves an audit record.
- Datasets behind an approved decision cannot be silently deleted.

### UC-1.24 — Dataset quality score (Not built)
**As an** AI/ML Engineer, **I want** a quality score per dataset version, **so that** I know if it is good enough to decide on.
- Score from duplicates, label completeness, scenario coverage, size and (for drafts) reviewer approval rate.
- Shows the rows to fix; policy can set a minimum for approval or CI.

### UC-2.11 — Notifications (Partial)
Left: Microsoft Teams; a Slack app (an incoming Slack webhook works); org-mandated events users cannot mute.

### UC-2.12 — Scheduled re-benchmark (Partial)
Left: owner-set cadence; runs flagged "scheduled" on the pinned dataset, saved prompt and production connection; a regression alert when quality falls below the project threshold or changes significantly from the last run; cap checks that notify instead of failing silently.

### UC-2.13 — Delta report and response (Not built)
**As an** owner, **I want** a delta report and a clear choice when something changes.
- Compares approved model and candidates on quality by metric, cost, latency, capabilities and compliance.
- Switch (through approval when required), Keep (with reason) or Snooze (until a date); each updates the alert and is logged; the report is exportable.

### UC-2.14 — Customer pricing (Partial)
Left: org price overrides per provider and model (discounts, committed rates, private hosting cost), effective-dated and audit-logged; recommendations show which price source was used; past briefs keep the price used at the time.

### UC-2.15 — Savings proposals (Not built)
**As a** Finance User or Platform Lead, **I want** savings proposals for high-spend projects.
- Rank projects by projected monthly cost; run the approved model against cheaper candidates on the same goldens (within caps).
- Each proposal shows savings next to quality change; the owner approves (becomes a Switch decision) or rejects; summary exportable.

### UC-2.16 — Portfolio dashboard (Partial)
Planning shows projected cost and cheaper alternatives. Left: one row per approved model with owner, approval state and approver, last evaluated, drift status, open alerts, monthly cost and dataset quality; filters (stale, drifting, over budget, awaiting approval); CSV export.

### UC-2.17 — CI gate (Not built)
**As an** AI/ML Engineer, **I want** my pipeline to run a benchmark on each prompt or model change and pass or fail the build.
- API keys scoped to a project for benchmark runs (keys today are `system` or `organization` scope).
- Start a run with a candidate prompt or model config, poll it, and get an optional callback.
- Project gate thresholds (per metric, dataset quality, cost per request, latency); pass/fail with detail; runs count against credits and caps; a documented CI example.

### UC-3.10 — Compliance policies (Partial)
Left: team and template scope (most restrictive wins); enforcement in Compare and collections; "blocked by policy" shown on already-selected items; versioned policy history; an alert when an approved model becomes non-compliant.

### UC-3.11 — Policy exceptions (Not built)
**As an** AI/ML Engineer, **I want** to request an exception for a blocked model.
- Request names model, project, reason, data class and duration; an approver grants (optionally with conditions) or denies with a reason.
- Grants are time-boxed, shown on the project, expire with a reminder, and appear in briefs and audit export.

### UC-3.13 — Governance reports (Partial)
Left: decision and exception registers, PDF output, weekly or monthly schedules delivered by email or kept in report history.

### UC-3.14 — Webhooks (Partial)
Left: events for exceptions and CI results; automatic disable after repeated failure.

### UC-3.15 — SSO/SAML (Not built)
Per-org SAML (and OIDC where Better Auth supports it), domain verification, attribute mapping, optional enforcement with a break-glass admin path, just-in-time users with group-to-role mapping, SCIM deprovisioning. Orgs without SSO are unaffected.

### UC-3.16 — Custom roles (Not built)
Admins build roles from the permission set; system roles stay fixed; roles assignable at org or team scope; effective permissions shown per user; deletion blocked while assigned; optional Approver and Security Reviewer templates.

---

## 7. Data, permissions and flags

- **New collections** these requirements would need: org provider connections, project templates, policy exceptions, price overrides, credit caps, savings proposals, report schedules.
- **Permissions:** reuse existing keys where possible (`benchmark.run` to propose, `benchmark.approve` to approve, `compliance.*`, `audit.*`, `report.*`, `apikey.*`, `webhook.*`). Add new ones only for new resources (for example provider connections, templates, exceptions, pricing). Current inventory: [`docs/03-modules/rbac/permission-and-flag-inventory.md`](../03-modules/rbac/permission-and-flag-inventory.md).
- **Flags:** every plan gets every feature; the only release flag held off is `enableDriftMonitoring`. New capabilities may ship behind a release flag but should not be tied to plans. Plan ids are `free | starter | growth | business | enterprise` (`business` is a legacy id read as `growth`); limits and prices are in `lib/features/billing/workflows/accounts/plan-config.ts`, default flags in `lib/modules/organization/organization.schema.ts`.

---

## 8. Success measures

| Theme | Indicator | Direction |
| --- | --- | --- |
| Speed | Median days from project creation to approved decision | Down |
| Flow | % projects that reach an approved model | Up |
| Trust | % datasets with a clean scan (and quality score above threshold) at decision time | Up |
| Governance | % approved models with an approver on record | Up |
| Continuity | Drift alerts acknowledged within target; % approved models evaluated in the last N days | Up |
| Cost | Realized savings from approved proposals; benchmark spend within caps | Up / within cap |
| Integration | Projects with a CI gate; webhook delivery success rate | Up |
| Real-world fit | % runs through customer provider connections | Up |

None of these are instrumented yet; define the analytics events with each feature.

---

## 9. Risks and open questions

| Risk | Notes |
| --- | --- |
| Storing customer provider credentials | Encryption at rest, rotation, per-call use in the worker, never queued; security review before launch. |
| Approval friction | Approval is configurable per org (`requireApproval`, self-approval off by default). |
| Two approval concepts | Baseline approval and decision approval should become one. |
| Personal-data detection accuracy | Rule-based; treat as risk reduction, not a guarantee. |
| Re-benchmark cost | Scheduled runs and savings reviews spend credits; caps (UC-1.21) come first. |
| Alert fatigue | Severity, per-project signal choice and snooze are required. |
| Customer pricing data | Commercially sensitive; restrict and redact in exports. |
| Delta significance | Define a significance test, sample size and judge controls before regression alerts and CI gates go live. |

---

## 10. Document control

| Version | Date | Notes |
| --- | --- | --- |
| 3.1 | 2026-12-13 | Matched to the code: gap table updated, built stories moved to user-stories, workspaces renamed projects, plan and flag facts corrected. |
| 3.0 (draft) | 2026-11-28 | Six workflows, approval and governance, BYO provider, drift and re-benchmark, FinOps, CI gate, portfolio, dataset trust, SSO and custom roles. |
| 2.x | — | [Archived PRD 2.x](../archive/requirements/prd-2.x/product-requirements-document.md). |
