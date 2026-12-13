# WiseStackAI — Product Requirements Document

**Version:** 3.0 (draft) | **Date:** 2026-11-28 | **Supersedes:** PRD 2.x (`docs/00_-requirements/product-requirements-document.md`)

> **Purpose of this version.** Make WiseStackAI practical for enterprise teams by closing the gaps between "a strong selection tool" and "the system of record for LLM decisions." This version adds six end-to-end workflows, a set of enabling features, and user stories with acceptance criteria. Canonical story detail should be merged into `docs/00-product/user-stories-by-module.md` (see §11).

---

## 1. Executive summary

WiseStackAI is a vendor-neutral decision intelligence platform for enterprise AI infrastructure. Today it supports the loop **scenario workspace → shortlist → golden dataset (upload, sample, or synthesis) → benchmark → three-tier recommendation → promoted choice → drift watch**, with catalog Compare, Model Collections, Model Scoring, Quick Compare and a Prompts library alongside.

Enterprise teams adopt a tool like this only when they can (a) test against the providers they actually pay for, (b) get a decision approved and defended, (c) keep it current without manual effort, and (d) show leadership and auditors what is in production. Most of these are Planned or Partial in the current product. PRD 3.0 defines them.

**One-line value (unchanged):** Define a scenario once; improve recommendations as evidence grows; keep final model choices current as the LLM market changes.

**What changes in 3.0:** WiseStackAI moves from a *one-time selection tool* to a *continuously governed decision system* — selection, approval, monitoring, re-benchmark, cost review and audit in one place.

---

## 2. Current-state assessment

### 2.1 Strengths to preserve

- The workspace is a durable record of why a model was chosen (requirements, shortlist, benchmarks, `validatedSelection`, decision history, drift watch).
- Golden synthesis lowers the cost of getting benchmark data.
- Quick Compare gives a fast first answer before a full benchmark.
- Strict tenant isolation, RBAC and append-only audit logging.

### 2.2 Gaps that block enterprise adoption

| # | Gap | Current status | Addressed by |
| --- | --- | --- | --- |
| G1 | No approval step; Engineering Leaders "approve" but nothing models proposed vs. approved | Not modeled | UC-1.18, 1.19, 1.20 |
| G2 | Compliance policies missing | Planned (T3) | UC-3.10, 3.11 |
| G3 | Reports and exports missing | Planned | UC-1.20, 3.13 |
| G4 | No org-scoped audit list/export | Gap in Audit module | UC-3.12 |
| G5 | Notifications and webhooks missing | Planned | UC-2.11, 3.14 |
| G6 | Invite emails only partly wired | Partial | UC-0.10 |
| G7 | Drift only partly built (schema, alerts list and watch endpoints exist; scanner does not) | Partial | UC-2.10, 2.12, 2.13 |
| G8 | Live testing only through OpenRouter; cost and quality will not match what enterprises pay (Azure OpenAI, Bedrock, Vertex, negotiated contracts) | Not supported | UC-0.8, 0.9, 2.14 |
| G9 | Fragmented navigation: Compare, Quick Compare, Collections, Prompts, Datasets and Benchmarks are separate places; first-time users do not know the next step | UX gap | UC-1.15, 1.16 |

---

## 3. Personas and their enterprise jobs

| Persona | Enterprise job added in 3.0 |
| --- | --- |
| AI/ML Engineer | Run the end-to-end flow quickly from a template; test on the org's own provider accounts; gate prompt/model changes in CI |
| Engineering Leader | Review and approve proposals; see a portfolio of production model choices; export decision briefs |
| Platform Lead | Set compliance policies, budget guardrails and drift/regression rules; approve exceptions |
| Finance User | Review spend by workspace; approve savings proposals; supply contract pricing |
| Org Admin | Connect provider accounts, configure SSO, custom roles, retention, notifications, invites |
| Security / Compliance Reviewer *(new, uses existing `viewer` + approver role)* | Verify data handling (PII, retention), review exceptions, export audit evidence |
| Superadmin | Unchanged; additionally operates new jobs (drift scan, re-benchmark) via Platform Ops |

---

## 4. Product principles for 3.0

1. **Evidence over anecdote.** Every decision links to runs, datasets, thresholds and approvers.
2. **Test what you will actually run.** Benchmarks and matches use the org's real providers and prices.
3. **Decisions are never "done."** Production choices are monitored and re-checked automatically.
4. **Guide, don't gate (until policy says gate).** The product always shows the next best action; hard blocks come only from org policy.
5. **Sensitive data is a first-class concern.** Datasets have PII controls, retention and quality signals.
6. **Existing boundaries hold.** MongoDB is the one store for records, results and the job queue; the web app owns auth and billing; workers run jobs and keep no state of their own; every tenant query includes `organizationId`.

---

## 5. Workflows

Each workflow lists the steps, the outcome, and the user stories that deliver it.

### WF-1 — New use case to approved model in days (flagship)

1. Create a workspace from a department template.
2. Run Quick Compare on a real prompt (and context) to get a top-N shortlist.
3. Generate a golden dataset from the team's own documents (synthesis); scan for PII; review and commit.
4. Run a benchmark on the shortlist against the org's provider connections.
5. Review the Performance / Budget / Balanced recommendation; discuss in comments.
6. Submit for approval; approver approves; model is promoted and drift watch turns on.
7. Export the decision brief.

**Outcome:** Time from new scenario to approved production model measured in days, with a complete record.
**Stories:** UC-1.15, 1.16, 1.17, 1.18, 1.19, 1.20, 1.21, 1.22, 1.24, 0.8, 0.9.

### WF-2 — Governed model approval

1. Platform Lead sets compliance policies (HIPAA, GDPR, SOC 2, data residency).
2. Catalog, Quick Compare, Compare and collections filter to allowed models automatically.
3. A user who needs a non-compliant model files an exception request.
4. An approver grants or denies with rationale; the exception is time-boxed and logged.
5. Every decision and exception is exportable for auditors.

**Stories:** UC-3.10, 3.11, 3.12, 3.13, 1.18, 1.20.

### WF-3 — New-model and regression response

1. A new matching model is released, pricing changes, or quality drifts.
2. The system alerts the workspace owner in Slack, Teams, email or in-app.
3. It automatically re-runs the stored golden dataset against the current production model and the new candidate.
4. The owner receives a delta report (quality, cost, latency).
5. The owner chooses **Switch**, **Keep** or **Snooze**; the choice (and approval where required) is logged.

**Stories:** UC-2.10, 2.11, 2.12, 2.13, 1.18.

### WF-4 — Cost optimization review (FinOps)

1. Finance or a Platform Lead selects the workspaces with the highest spend.
2. For each, the system runs the current production model against cheaper candidates on the same goldens.
3. A savings proposal shows projected savings next to the quality delta, using the org's actual contract pricing and volume.
4. The workspace owner approves or rejects; approved proposals become a Switch decision.

**Stories:** UC-2.14, 2.15, 2.16, 0.8, 1.18, 1.21.

### WF-5 — Prompt and model change gate (CI)

1. A pipeline calls the WiseStackAI API when a prompt or model configuration changes.
2. The benchmark runs on the workspace's golden dataset using the saved prompt.
3. The build passes or fails against thresholds configured in the workspace.
4. The result is posted back (callback/webhook) and links to the decision record.

**Stories:** UC-2.17, 3.14, 1.21, 1.24.

### WF-6 — Executive portfolio view

1. A single dashboard lists every production model choice with owner, last-evaluated date, drift status, monthly cost and approval state.
2. Leaders filter by team, stale (not evaluated in N days), over budget, or drifting.
3. They open any row to its workspace and decision record, or export the portfolio.

**Stories:** UC-2.16, 1.18, 2.10.

---

## 6. Scope and priority

Priority is independent of tier: it states delivery order. Tier states which plan or release grouping a capability belongs to.

| Priority | Focus | Stories |
| --- | --- | --- |
| **Now** (unblocks pilots) | Invite email, approval status on decisions, decision-brief export, org audit export, next-step checklist, PII controls on datasets | UC-0.10, 1.15, 1.18, 1.20, 3.12, 1.22 |
| **Next** (proves ongoing value) | Drift scanner with Slack/Teams alerts, scheduled re-benchmark, bring-your-own provider, workspace templates | UC-2.10, 2.11, 2.12, 2.13, 0.8, 0.9, 1.17 |
| **Later** (expands buyers) | Compliance policies, TCO and FinOps dashboards, CI gate, portfolio dashboard, SSO and custom roles | UC-3.10, 3.11, 2.14, 2.15, 2.16, 2.17, 3.15, 3.16 |
| **Supporting** (schedule alongside the above) | Navigation, comments, budget guardrails, retention, quality score, governance reports, webhooks | UC-1.16, 1.19, 1.21, 1.23, 1.24, 3.13, 3.14 |

**Recommended first investment:** Workflow 3 (drift and re-benchmark) together with bring-your-own provider (UC-0.8/0.9). They make the product something teams keep open after the decision.

**Note on SSO/SAML and custom roles (UC-3.15, 3.16):** previously Tier 3. Enterprise procurement often requires them even for a pilot, so they should be reviewed for early delivery on a per-customer basis.

---

## 7. User stories

**ID note.** IDs below extend the existing scheme (UC-0.x foundation, UC-1.x Team plan, UC-2.x Platform/FinOps, UC-3.x Governance). Ranges UC-0.8+, UC-1.15+, UC-2.10+ and UC-3.10+ are proposed; reconcile against `user-stories-by-module.md` before merging to avoid collisions (UC-0.7 and UC-1.13 are already reserved for Model Scoring/Quick Compare).

### 7.1 Tier 0 — Platform foundation

#### UC-0.8 — Connect organization provider accounts (bring-your-own provider)
**As an** Org Admin, **I want** to connect my organization's own provider accounts and endpoints (Azure OpenAI, AWS Bedrock, Google Vertex, other private or OpenAI-compatible deployments), **so that** tests and cost projections reflect what we actually run and pay for.
**Acceptance criteria**
- Admin can add, test, rotate and remove a connection per provider, scoped to the organization (and optionally restricted to specific teams).
- Secrets are stored encrypted, never returned to the client after save, and never sent to logs, traces or the browser bundle.
- A connection test reports success or a clear failure reason; failed connections are flagged and not used for runs.
- Each connection maps provider model deployments to inference catalog `modelId`s so results join to the registry.
- All changes are audit-logged; permissions `providerConnection.read|manage`.
**Module:** new `provider-connections` (Integration/Core); the worker decrypts each credential when it makes a call; queued jobs carry connection ids, never secrets ([security design](../03-modules/provider-connections/security-design.md)).

#### UC-0.9 — Run Quick Compare and Benchmarks through organization connections
**As an** AI/ML Engineer, **I want** to choose whether a match or benchmark runs through the platform default (OpenRouter) or one of my org's connections, **so that** results match production behavior.
**Acceptance criteria**
- Quick Compare wizard and benchmark setup show a "Run through" selector listing only active connections that cover the selected models.
- The run record stores which connection was used; results show it per model.
- Credit estimates distinguish platform-billed runs from runs billed to the customer's own provider account.
- If a connection fails mid-run, per-model errors are reported and partial results are kept (consistent with current Quick Compare behavior).
- Mock remains the default test path.

#### UC-0.10 — Reliable invitation email delivery
**As an** Org Admin, **I want** invites to be emailed and re-sendable, **so that** onboarding does not depend on copying links manually.
**Acceptance criteria**
- Creating an invite sends an email with the secure token link (7-day TTL).
- Admin can resend and revoke a pending invite; resend invalidates earlier tokens.
- Invite status (sent, delivered/failed, accepted, expired) is visible in the members list.
- Bounce or send failure is surfaced to the admin, not silent.
- Invite creation, resend, revoke and acceptance are audit-logged.

### 7.2 Tier 1 — Team plan (guidance, collaboration, decisions, data trust)

#### UC-1.15 — "What next" panel on the workspace overview
**As an** AI/ML Engineer, **I want** the workspace overview to show the single most useful next action, **so that** I always know how to move forward.
**Acceptance criteria**
- Panel derives its state from existing progress stages: Discovering → Models selected → Evaluated → Saved → Monitoring (plus new states: Awaiting approval, Drift alert open).
- Each stage offers one primary action with a deep link (e.g., Discovering → "Run Quick Compare" or "Pick candidates"; Models selected → "Add golden dataset"; Evaluated → "Submit for approval"; Saved → "Turn on drift watch").
- A secondary checklist shows completed and remaining steps with who and when.
- Blocked steps show the reason (e.g., "Dataset needs PII review").
- Visible to anyone with `preset.read`; actions respect permissions.

#### UC-1.16 — Connected navigation across Compare, Quick Compare, Collections, Prompts, Datasets and Benchmarks
**As a** first-time user, **I want** these tools to hand off to each other within my workspace journey, **so that** I do not have to know where to go next.
**Acceptance criteria**
- Compare results can add selected models to the workspace shortlist or to a collection in one click.
- Quick Compare winner, collection and prompt-library entries can start a benchmark with items preselected (extends existing winner → shortlist behavior).
- Datasets and Prompts launched from a workspace return to that workspace after save.
- A breadcrumb/journey strip in the workspace shows where each tool sits in the flow.
- Existing routes and redirects continue to work.

#### UC-1.17 — Workspace templates by department
**As an** Engineering Leader or Platform Lead, **I want** department-specific workspace templates, **so that** teams start from proven setups.
**Acceptance criteria**
- A template bundles: scenario, starter prompts, dataset schema/sample format, requirement defaults, benchmark thresholds, and (optionally) recommended collections.
- Ships with starter templates (e.g., customer support, claims processing, contract review) and lets org admins/team admins create, edit, version and share their own (`private` | `team` | `org`, matching collections and prompts).
- "New workspace" offers templates; creating from a template copies values (later template edits do not change existing workspaces).
- Templates can pin required policies (e.g., "must pass PII scan before benchmark").
- Permissions `template.read|manage`.

#### UC-1.18 — Decision approval workflow
**As an** Engineering Leader, **I want** recommendations to go through an explicit proposed → approved flow, **so that** high-stakes model choices have an accountable approver.
**Acceptance criteria**
- Decision statuses: Draft → Proposed → Approved | Changes requested | Rejected; Approved sets/updates `validatedSelection`.
- Proposer submits a decision with chosen tier (Performance / Budget / Balanced), rationale, linked benchmark(s) and thresholds met.
- Org or team configures who may approve (role or named users) and whether approval is required for promotion; self-approval can be disallowed.
- Approvers are notified (UC-2.11 where available; in-app at minimum); approval/rejection captures reason.
- Decision history shows each state change with actor, timestamp and rationale; all transitions are audit-logged.
- Permissions `decision.submit|approve`.
- Replaces ad-hoc promotion: existing "accept winner" becomes a proposal when approval is required.

#### UC-1.19 — Review and comments on recommendations
**As an** approver or reviewer, **I want** to comment on a recommendation, benchmark result or decision, **so that** discussion happens in context.
**Acceptance criteria**
- Threaded comments on a recommendation, a decision, and a benchmark result (per model), with @mentions of workspace members.
- Comments can be resolved; unresolved comments are shown on the approval screen.
- Mentions trigger notifications; comments are tenant-scoped and audit-logged (create/edit/delete as append-only history).
- Permission `decision.comment`; viewers can read but not write.

#### UC-1.20 — One-click decision brief (PDF)
**As an** Engineering Leader, **I want** to export a decision brief, **so that** I can share the rationale with executives and auditors.
**Acceptance criteria**
- Brief includes: scenario and requirements, candidates considered, dataset summary (size, source, quality score, PII status), benchmark method and results, three-tier recommendation, selected model, approver(s) and timestamps, open comments/exceptions, drift status.
- Exports as PDF; also available as Markdown/JSON for downstream systems.
- Generated from stored records (reproducible); includes version/date stamp.
- Respects `benchmark.export` permission and tenant scope; export event is audit-logged.

#### UC-1.21 — Benchmark budget guardrails
**As a** Platform Lead, **I want** credit estimates before runs and spending caps per team, **so that** benchmarks do not create surprise costs.
**Acceptance criteria**
- Every benchmark, synthesis, matcher and scheduled re-benchmark shows an estimate before start (extends existing Quick Compare estimate).
- Org admins can set monthly credit caps per team and per workspace, plus a soft-warning threshold.
- Runs that would exceed a cap are blocked with an explanation and an option to request a cap increase.
- Usage by team and workspace is visible; alerts fire at warning threshold (notification where available).
- Refund behavior on failed/cancelled runs follows existing rules.

#### UC-1.22 — PII scan and redaction for datasets and synthesis
**As a** Security Reviewer, **I want** datasets and source documents scanned for sensitive data before use, **so that** we do not leak PII into prompts or third-party providers.
**Acceptance criteria**
- Upload, sample-catalog copy and golden synthesis (documents and pasted contexts) run a PII/sensitive-data scan before synthesis generation and before commit.
- Findings list type, location and count; user can redact/mask, exclude rows, or acknowledge with justification (if policy allows).
- Org policy can require a clean scan before a dataset can be used in benchmarks or sent to external providers.
- Scan status (not scanned, clean, findings, redacted, acknowledged) is shown on datasets and in the decision brief.
- Scan results do not store the raw sensitive values beyond what is needed for redaction review; actions are audit-logged.

#### UC-1.23 — Dataset retention settings
**As an** Org Admin, **I want** to set retention rules for datasets, source documents and run outputs, **so that** we meet internal data policies.
**Acceptance criteria**
- Configurable retention per org (with optional per-dataset override): source documents, draft synthesis rows, committed datasets, benchmark outputs.
- Items approaching expiry are flagged; expired items are deleted or anonymized per setting, with a deletion record in audit logs.
- Datasets referenced by an approved decision cannot be silently deleted; admin is told what depends on them and can archive the snapshot instead.
- Retention settings are visible in the dataset detail and the decision brief.

#### UC-1.24 — Golden dataset quality score
**As an** AI/ML Engineer, **I want** a quality score for each golden dataset, **so that** I know whether it is trustworthy enough to base a decision on.
**Acceptance criteria**
- Score computed per version from: duplicate/near-duplicate rate, label/expected-output completeness, coverage of scenario categories, size adequacy, and (for synthesized rows) reviewer approval rate and confidence.
- Score shows contributing factors and specific rows to fix (e.g., list of duplicates).
- Workspace or org policy can set a minimum score for approval or CI gating.
- Score is stored on the dataset version and displayed in benchmarks and the decision brief.

### 7.3 Tier 2 — Platform / FinOps (continuity and cost)

#### UC-2.10 — Drift and new-model scanner
**As a** Platform Lead, **I want** the system to detect relevant changes against active production choices, **so that** teams find out without manual checks.
**Acceptance criteria**
- Scheduled scan (hourly/daily/weekly UTC, via the Jobs framework) checks workspaces with `driftWatch.enabled` for: newly released models that match the scenario requirements, price changes on the selected model or provider, deprecation/retirement of the selected model, and quality regression from re-benchmark (UC-2.12).
- Each finding becomes a `driftAlerts` record with type, severity, evidence and link to the workspace.
- Findings respect org compliance policy (UC-3.10 when present) so non-compliant models are not proposed.
- Scan failures are recorded and visible in Platform Ops; scanning one tenant never reads another tenant's data.
- Workspace owner can configure which signal types to watch.

#### UC-2.11 — Notifications (in-app, email, Slack, Microsoft Teams)
**As a** workspace owner or approver, **I want** alerts where I already work, **so that** I act quickly on approvals, drift and budgets.
**Acceptance criteria**
- Notification events: approval requested/decided, comment mention, drift/new-model/regression alert, re-benchmark complete, budget warning/exceeded, exception requested/decided, invite status.
- Channels: in-app (always), email, Slack, Microsoft Teams; configurable per user and per org default; org admin connects Slack/Teams.
- Notifications link directly to the relevant workspace, decision or report.
- Users can mute by event type; critical events (e.g., policy violation) cannot be fully muted by users if org policy marks them mandatory.
- Delivery failures are logged and retried; no sensitive dataset content is included in message bodies.
- Permission `notification.manage` for org-level configuration.

#### UC-2.12 — Scheduled re-benchmark against stored goldens
**As a** workspace owner, **I want** the stored golden dataset re-run automatically, **so that** I can verify production quality over time and against new candidates.
**Acceptance criteria**
- Owner configures cadence (e.g., weekly, monthly) and candidates (current production model plus selected or auto-suggested challengers).
- Runs use the pinned dataset version, saved prompt and the same provider connection as the production choice (UC-0.9).
- Results are stored as normal benchmarks linked to the workspace and flagged as "scheduled."
- Credit estimate and cap checks apply (UC-1.21); a run blocked by a cap raises a notification rather than failing silently.
- Quality below the workspace threshold, or a significant delta vs. the previous scheduled run, raises a regression alert (UC-2.10).

#### UC-2.13 — Regression and new-model response with delta report
**As a** workspace owner, **I want** a delta report and a clear choice when something changes, **so that** I can decide quickly and leave a record.
**Acceptance criteria**
- Alert opens a response view comparing current production model vs. candidate(s): quality by metric, cost, latency, context/capability differences, compliance status.
- Owner chooses **Switch**, **Keep** or **Snooze** (snooze requires a date; alert re-opens after it).
- Switch creates a proposal in the approval workflow (UC-1.18) when approval is required; Keep records rationale; each action closes or updates the alert.
- Decision history records trigger, evidence (run IDs), choice, actor and timestamp.
- Delta report is exportable (reuses decision brief format).

#### UC-2.14 — TCO inputs and customer-supplied pricing
**As a** Finance User, **I want** to supply volumes, token mix and our negotiated prices, **so that** cost projections reflect our real spend.
**Acceptance criteria**
- Per workspace: expected monthly requests, average input/output tokens (or a measured token mix from benchmark runs), growth assumption.
- Org-level price overrides per provider/model (discounts, committed-use rates, private-deployment hourly cost) that override catalog list prices in TCO and recommendations.
- Recommendations and Budget tier show which price source was used (catalog vs. override).
- Changes to overrides are audit-logged and effective-dated; past decision briefs keep the prices used at the time.
- Permissions `billing.manage` or a dedicated `pricing.manage`.

#### UC-2.15 — Cost optimization review and savings proposals
**As a** Finance User or Platform Lead, **I want** to review high-spend workspaces and get savings proposals, **so that** we reduce spend without unacceptable quality loss.
**Acceptance criteria**
- Review screen ranks workspaces by projected monthly cost and shows potential savings.
- "Run review" executes the current production model vs. cheaper candidates on the same goldens (subject to budget caps).
- Each proposal shows projected savings next to the quality delta and whether it stays within the workspace's quality threshold.
- Workspace owner approves or rejects the proposal; approval becomes a Switch decision through UC-1.18.
- Review summary exportable for finance (CSV/PDF).
- Permissions: Finance User can view and request reviews, workspace owner approves.

#### UC-2.16 — Executive portfolio dashboard
**As an** Engineering Leader, **I want** one view of every production model choice, **so that** I can see what is stale, drifting or overpriced.
**Acceptance criteria**
- One row per workspace with a promoted model: owner, team, scenario, production model/provider, approval state and approver, last evaluated, drift status, open alerts, monthly cost (projected and actual where available), dataset quality score.
- Filters: team, owner, stale (> N days since benchmark), drifting, over budget, awaiting approval, policy exception active.
- Rows link to the workspace and decision record; export to CSV/PDF.
- Aggregates: total projected spend, count by status, models in use by provider.
- Reads existing `validatedSelection`, `driftWatch`, benchmark and billing data; adds no cross-tenant access (`organizationId` on every query). Permission `portfolio.read` (default for Engineering Leader and viewer).

#### UC-2.17 — CI gate via API for prompt and model changes
**As an** AI/ML Engineer, **I want** my pipeline to run a WiseStackAI benchmark on each prompt or model change and pass/fail the build, **so that** regressions are caught before release.
**Acceptance criteria**
- API keys can be scoped to benchmark runs for specific workspaces (`apikey.create` with benchmark scope); Bearer auth enforces org and workspace scope.
- Endpoint to start a run with a candidate prompt and/or model config, returning a run ID; endpoint to poll status; optional callback/webhook on completion (UC-3.14).
- Workspace stores gate thresholds (per metric, minimum dataset quality score, max cost per request, max latency); response returns pass/fail with per-threshold detail.
- Result record links to the workspace decision history and is flagged "CI."
- Runs count against credits and caps (UC-1.21); rate limits apply.
- Provide a documented example for common CI systems.

### 7.4 Tier 3 — Enterprise governance

#### UC-3.10 — Compliance policies with automatic catalog filtering
**As a** Platform Lead, **I want** to define organization-wide compliance policies, **so that** only allowed models are visible and recommendable.
**Acceptance criteria**
- Policy builder supports: required certifications (HIPAA, SOC 2, GDPR, others in registry metadata), data residency/region, provider allow/deny lists, and required data-handling attributes.
- Policy applies to catalog browse, Compare, collections, Quick Compare top-N, benchmark shortlists, recommendations, and drift proposals; filtered items show "blocked by policy" with the reason where the user already has the item selected.
- Policies can be scoped to org, team or workspace template; most restrictive wins.
- Policy changes are versioned and audit-logged; existing promoted models that become non-compliant raise an alert (UC-2.10).
- Permissions `compliance.configure|view`.

#### UC-3.11 — Policy exception requests and approval
**As an** AI/ML Engineer, **I want** to request an exception to use a model blocked by policy, **so that** legitimate needs are not stuck.
**Acceptance criteria**
- Requester provides model, workspace, justification, data classification and requested duration.
- Designated approver (e.g., Platform Lead, Security Reviewer) approves, denies or approves with conditions; decision includes reason.
- Approved exceptions are time-boxed, scoped to the workspace, shown on the workspace and portfolio dashboard, and expire automatically with a prior reminder.
- Exceptions appear in the decision brief and in audit export.
- All steps are audit-logged and notify the requester and approver.

#### UC-3.12 — Organization audit log list and export
**As a** Compliance Reviewer or Org Admin, **I want** to view and export my organization's audit log, **so that** I can provide evidence to auditors.
**Acceptance criteria**
- Org-scoped API and UI to list audit entries with filters (actor, action, resource type, workspace, date range) and pagination.
- Export to CSV and JSON for a filtered range; export itself is audit-logged.
- Entries remain append-only; before/after payloads are shown with sensitive fields redacted.
- Permissions `audit.read` and `audit.export`; viewers have read-only access.
- Existing superadmin audit route is unchanged.

#### UC-3.13 — Governance and audit-ready report exports
**As an** Engineering Leader or Compliance Reviewer, **I want** scheduled and on-demand reports, **so that** governance reviews are routine.
**Acceptance criteria**
- Report types: decision register (all approved decisions with approvers), exception register, policy compliance status, audit summary, and financial summary (links to UC-2.15/2.16 data).
- Output formats: PDF and CSV; optional schedule (weekly/monthly) delivered by email or stored in the org's report history.
- Reports are generated from stored records, stamped with date range and generator, and are tenant-scoped.
- Permissions `report.generate` and `report.export`; each generation and download is audit-logged.

#### UC-3.14 — Outbound webhooks
**As a** Platform Lead or Org Admin, **I want** WiseStackAI to send events to our systems, **so that** we can integrate with ticketing, CI and internal tools.
**Acceptance criteria**
- Admin registers endpoints with a signing secret and selects event types (decision status changed, benchmark completed, CI gate result, drift alert, exception decided, budget threshold).
- Deliveries are signed, retried with backoff, and show delivery logs (status, attempts, last error) in the UI; endpoints can be disabled automatically after repeated failure.
- Payloads contain identifiers and summary values, not raw dataset content or secrets.
- Permission `webhook.manage`; changes audit-logged.

#### UC-3.15 — SSO/SAML
**As an** Org Admin, **I want** users to sign in through our identity provider, **so that** access follows corporate identity policy.
**Acceptance criteria**
- Configure SAML (and OIDC where Better Auth supports it) per organization: IdP metadata, domain verification, attribute mapping.
- Optional enforcement (password/social login disabled for verified domains); break-glass admin path documented.
- Just-in-time user creation with default role; group/claim → role mapping.
- Sign-in events and configuration changes are audit-logged.
- Existing email/password and social login unaffected for orgs that do not enable SSO.

#### UC-3.16 — Custom roles
**As an** Org Admin, **I want** to create custom roles from the permission set, **so that** access matches our structure (e.g., Security Reviewer, Approver, Finance Analyst).
**Acceptance criteria**
- Admin creates roles by selecting from the global permission set (including new permissions in §9); system roles remain immutable.
- Roles can be assigned at org or team scope through memberships.
- UI shows effective permissions per user; role changes are audit-logged and take effect on next request.
- Role deletion is blocked while assigned (or requires reassignment).
- Seed an optional "Approver" and "Security Reviewer" role template.

---

## 8. Module and architecture impact

| Area | Change | Status today |
| --- | --- | --- |
| Decisions / approvals | New decision states, approver config, comments; extends Preset/Benchmark decision history | New (extends Preset, Recommendation) |
| Provider connections | Encrypted org credentials, resolved per call in the worker; catalog mapping | New |
| Worker and job queue | Run through customer connections; scheduled and CI runs; PII scan and quality scoring jobs | Extend |
| Drift | Scanner job (Jobs framework), re-benchmark scheduler, regression thresholds, response view | Partial → Implemented |
| Notification | Channel adapters (email, Slack, Teams), preferences, delivery log | Planned → Implemented |
| Webhook | Outbound signed deliveries; inbound Stripe unchanged | Planned → Implemented |
| Compliance | Policy builder, filter service used by registry, matcher, compare, collections, drift | Planned → Implemented |
| Audit | Org-scoped list/export APIs and UI | Partial → Implemented |
| Report | Decision brief, registers, scheduled reports (PDF/CSV) | Planned → Implemented |
| Templates | Workspace templates (new collection) | New |
| Dataset module | PII scan, retention, quality score on versions | Extend |
| Billing | Caps per team/workspace, estimates, price overrides | Partial → Extend |
| API keys | Benchmark scope per workspace; CI endpoints | Partial → Extend |
| Auth / RBAC | SSO/SAML, custom roles | Planned (T3) |
| Invite | Email send/resend/revoke, status | Partial → Implemented |
| UI shell | Next-step panel, connected navigation, portfolio dashboard | New |

### Constraints that continue to apply
- The web app owns auth, RBAC and billing; web and worker share one MongoDB, and workers hold no state another process needs.
- Every tenant-scoped query includes `organizationId`; every mutation writes an append-only audit entry.
- New job types (provider-connection execution, PII scan, scheduled runs, CI) are queue jobs with typed, ids-only payloads and a registered worker handler.
- Marketing/app import separation is unchanged.

---

## 9. Proposed new data and permissions

**Collections (tenant-scoped, require `organizationId`):** `providerConnections`, `decisions` (or decision subdocuments on `presets`, see open questions), `decisionComments`, `workspaceTemplates`, `policyExceptions`, `notificationPreferences`, `notificationDeliveries`, `webhookEndpoints`, `webhookDeliveries`, `priceOverrides`, `budgetCaps`, `datasetScanReports`, `savingsProposals`, `reportDefinitions`, `reportRuns`.

**Permissions:** `providerConnection.read|manage`, `decision.submit|approve|comment`, `template.read|manage`, `policy.exception.request|approve`, `notification.manage`, `webhook.manage`, `pricing.manage`, `portfolio.read`, `budget.manage`, plus existing `compliance.*`, `audit.*`, `report.*`, `apikey.*`.

**Feature flags (`systemConfig` / org `featureFlags`):** `enableApprovals`, `enableProviderConnections`, `enableDriftScanner`, `enableNotifications`, `enableCompliancePolicies`, `enablePortfolio`, `enableCiGate`, `enableWebhooks`.

---

## 10. Success measures

| Theme | Indicator | Target direction |
| --- | --- | --- |
| Speed | Median days from workspace creation to approved decision | Down; target days, not weeks |
| Adoption of flow | % workspaces created from templates; % reaching Saved | Up |
| Trust | % datasets with clean PII scan and quality score above threshold at decision time | Up |
| Governance | % production choices with approver on record; audit export requests fulfilled in-product | Up |
| Continuity | Drift alerts acknowledged within SLA; % production choices evaluated within last N days | Up |
| Cost | Realized savings from approved savings proposals; benchmark spend vs. caps | Up / within cap |
| Integration | Number of workspaces with CI gate; webhook deliveries success rate | Up |
| Real-world fit | % runs through customer provider connections | Up |

---

## 11. Rollout and documentation updates

1. Merge stories into `docs/00-product/user-stories-by-module.md` under the new ID ranges (resolve collisions first).
2. Create `module-context.md` for: approvals/decisions, provider-connections, notification, compliance, workspace-templates, portfolio; update Dataset, Drift, Audit, Report, Billing, API Key, Invite contexts.
3. Update `main-modules-summary.md` (new modules, statuses) and `system-summary.md` (core workflow, release tiers, personas).
4. Update `workspace-glossary.md` with: Decision (proposed/approved), Provider connection, Template, Exception, Portfolio.
5. Add new E2E flows to `e2e-test-scenarios.md` for WF-1 to WF-6.
6. Update the version table in `project-brief.md`.

---

## 12. Risks and open questions

| Risk / question | Notes |
| --- | --- |
| Storing customer provider credentials | Needs encryption at rest, rotation, least-privilege use in the worker (decrypted per call, never queued), and a security review before launch. Consider customer-managed key option later. |
| Approval friction | Make approval optional per org/team/template; default off for sandbox workspaces. |
| Decision storage shape | Dedicated `decisions` collection vs. embedded history on presets. Recommend a dedicated collection for querying (portfolio, registers). |
| PII detection accuracy | Treat as risk reduction, not a guarantee; show confidence and allow policy-based blocking. |
| Re-benchmark cost | Scheduled runs and savings reviews consume credits; caps and estimates (UC-1.21) are prerequisites. |
| Alert fatigue | Severity levels, per-workspace signal selection and snooze (UC-2.13) are required, not optional. |
| Customer pricing data | Overrides may be commercially sensitive; restrict to `pricing.manage` and redact in shared exports unless allowed. |
| Slack/Teams data exposure | Message content limited to identifiers and summaries. |
| ID collisions | Proposed UC ranges need reconciliation (see §7). |

---

## 13. Traceability: suggestion → requirement

| Suggestion from product review | Requirement(s) |
| --- | --- |
| Gap: no approval step | UC-1.18, UC-1.19 |
| Gap: governance and reporting (compliance policies) | UC-3.10, UC-3.11 |
| Gap: reports/exports | UC-1.20, UC-3.13 |
| Gap: org-scoped audit list/export | UC-3.12 |
| Gap: notifications and webhooks | UC-2.11, UC-3.14 |
| Gap: invite emails | UC-0.10 |
| Gap: drift partly built | UC-2.10, UC-2.12, UC-2.13 |
| Gap: OpenRouter-only live testing | UC-0.8, UC-0.9, UC-2.14 |
| Gap: fragmented navigation | UC-1.15, UC-1.16 |
| Workflow 1: new use case to approved model | WF-1; UC-1.15–1.22, 1.24, 0.8, 0.9 |
| Workflow 2: governed model approval | WF-2; UC-3.10–3.13, 1.18, 1.20 |
| Workflow 3: new-model and regression response | WF-3; UC-2.10–2.13 |
| Workflow 4: cost optimization review | WF-4; UC-2.14, 2.15, 2.16 |
| Workflow 5: prompt and model change gate (CI) | WF-5; UC-2.17, 3.14 |
| Workflow 6: executive portfolio view | WF-6; UC-2.16 |
| Feature: bring-your-own provider keys/endpoints | UC-0.8, UC-0.9 |
| Feature: workspace templates | UC-1.17 |
| Feature: dataset trust (PII scan/redaction) | UC-1.22 |
| Feature: dataset trust (retention) | UC-1.23 |
| Feature: dataset trust (quality score) | UC-1.24 |
| Feature: review and comments on recommendations | UC-1.19 |
| Feature: benchmark budget guardrails | UC-1.21 |
| Feature: "what next" panel | UC-1.15 |
| Feature: SSO/SAML | UC-3.15 |
| Feature: custom roles | UC-3.16 |
| Priority: Now / Next / Later | §6 |
| Recommended focus: drift + bring-your-own provider | §6 |

---

## 14. Document control

| Version | Date | Notes |
| --- | --- | --- |
| 3.0 (draft) | 2026-11-28 | Enterprise practicality release: six workflows, approval/governance, BYO provider, drift and re-benchmark, FinOps, CI gate, portfolio, dataset trust controls, SSO and custom roles; 28 new user stories. |
| 2.x | — | Prior PRD (summary of `docs/00-product/`); see project brief version table. |
