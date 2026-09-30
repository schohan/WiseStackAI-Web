# WiseStackAI Requirement Summary

**Purpose:** This document is a simplified feature and workflow summary for developers. Use it alongside the backend requirements document to understand which workflows are handled by the backend application, which are implemented by the web app, and how the major modules fit together.

**Source of truth:** Product behavior in `docs/00-product/user-stories-by-module.md` and `docs/00-product/system-use-cases.md`. Architecture and module boundaries in `docs/02-architecture/` and `docs/03-modules/`.

---

## 1. Product Summary

WiseStackAI helps enterprise AI teams choose the right LLM by combining:

- A continuously refreshed model registry with pricing, benchmarks, capabilities, latency, compliance, and provider metadata.
- Scenario-based presets that capture the application need and improve matching as users add more evidence.
- Candidate model selections and final model lists for each scenario.
- Golden datasets that let teams evaluate models against their own real-world examples.
- Multi-dimensional comparison across performance, cost, latency, scenario fit, and data quality.
- Three recommendation options: **Performance**, **Budget**, and **Balanced**.
- Decision history, exports, audit trails, drift monitoring, and governance workflows.

The platform is a decision and evaluation system. It is not a production inference proxy, and it does not track customer usage billing for production inference traffic.

---

## 2. Ownership Split

### Backend Application Responsibilities

The backend application owns long-running work, trusted data, and system-of-record behavior:

- Maintain the global model and provider registry.
- Crawl or ingest model pricing, benchmark scores, latency, capability, provider status, compliance flags, data quality, and deprecation metadata.
- Expose public configuration so the web app can self-configure feature flags, supported filters, tier limits, and other runtime settings.
- Store organizations, teams, users, roles, projects, presets, datasets, evaluations, reports, billing state, audit logs, alerts, and integrations.
- Execute evaluations against golden datasets through background jobs.
- Score evaluation results and generate Performance, Budget, and Balanced recommendations.
- Generate reports asynchronously, including evaluation, financial, compliance, and audit-ready reports.
- Run scheduled drift/new-model watches against selected evaluations and final scenario model selections.
- Send notifications for evaluation completion, drift alerts, billing events, and report readiness.
- Enforce tenant isolation, permissions, tier limits, audit logging, and immutable decision history.

### Web App Responsibilities

The web app owns the user-facing workflows and presentation layer:

- Render onboarding, dashboards, settings, registry, presets, datasets, evaluations, reports, billing, and governance screens.
- Let users browse, search, filter, compare, and inspect models from backend-provided registry data.
- Let users create and manage scenario presets, select candidate models, upload and version golden datasets, configure evaluations, promote final model selections, and request exports.
- Trigger backend actions through APIs, such as creating evaluations, requesting reports, configuring drift monitoring, and starting billing checkout.
- Poll or subscribe to backend status for evaluations, report generation, drift alerts, and other async workflows.
- Display backend-generated recommendations, analysis results, decision history, audit trails, and report downloads.
- Provide role-appropriate UI for Org Admins, AI/ML Engineers, Engineering Leaders, Platform Leads, Finance Users, and Superadmins.

---

## 3. Core Workflows

### 3.1 Organization Onboarding and Access

**Primary users:** Superadmin, Org Admin, invited team members.

**Web app handles:**

- Organization setup screens.
- Team creation and member invite forms.
- User and role management UI.
- Account restore or no-access states when a user is removed or soft-deleted.

**Backend handles:**

- Organization, team, invite, membership, and role persistence.
- Invite token validation and acceptance.
- Session revocation when users are removed.
- Permission checks and audit logging for access changes.

### 3.2 Scenario-Based Model Discovery

**Primary users:** AI/ML Engineer, Engineering Leader, Superadmin.

**Web app handles:**

- Scenario selection/input, progressive refinement, registry browser, search, sorting, pagination, and model detail views.
- Model selection actions from scenario-matched results.
- Comparison UI for selected models.
- Superadmin UI for adding, updating, and deprecating models if enabled.

**Backend handles:**

- Registry APIs for models and providers.
- Scenario matching and optional refinement filters by provider, capability, status, pricing, benchmarks, context window, latency, and data quality.
- Scheduled or configured refresh jobs for pricing and benchmark data.
- Audit logs for registry management.

### 3.3 Scenario Presets

**Primary users:** AI/ML Engineer, Platform Lead.

**Web app handles:**

- Preset create, edit, clone, delete, and share screens.
- Form capture for scenario/task, quality targets, latency targets, provider preferences, context window, evaluation criteria, and project/team scope.
- Display of matched models, confidence/rationale, model selection controls, and final model list.

**Backend handles:**

- Preset storage, versioned scenario state, selected model ids (shortlistedModelIds), and final model selections.
- Matching scenario presets against the current model registry.
- Applying org policies and tier limits.
- Persisting audit events for preset changes.

### 3.4 Golden Datasets

**Primary users:** AI/ML Engineer.

**Web app handles:**

- Dataset upload flow for JSON/CSV or future file uploads.
- Dataset metadata, version history, validation errors, and sample preview.
- Selection of dataset and version during evaluation setup.

**Backend handles:**

- Dataset storage, validation, versioning, and lifecycle.
- Dataset limits by tier and organization.
- File or object storage integration for large datasets when supported.
- Blocking unsafe deletion when datasets are referenced by evaluations.

### 3.5 Multi-Dimensional Analysis

**Primary users:** AI/ML Engineer, Engineering Leader.

**Web app handles:**

- Model selection from scenario preset model selection, all matching scenario models, or manual choices.
- Comparison tables and charts across performance, cost, latency, scenario fit, and data quality.
- Drill-down, re-ranking, and missing-data presentation.

**Backend handles:**

- Structured comparison results from registry, scenario preset, model selection, and evaluation data.
- Cost projections based on token pricing and workload assumptions.
- Benchmark normalization and missing-data flags.
- Compliance and latency dimensions used by the UI.

#### Economic semantics

- `projected` cost is a forecast from a declared workload profile and a captured registry-price snapshot. It is not production or provider-billed spend.
- `observed_test_run` cost is limited to a Model Matcher or evaluation test run.
- `platform_credits` are WiseStackAI billing units and are never converted into provider spend.
- Workload profiles define request volume, request period, input/output tokens per request, days per month, optional low/base/high scenarios, currency, and assumptions.
- Projections must expose missing price data and excluded extras. Monthly and per-request budget checks use the same declared input/output workload math.

### 3.6 Evaluations

**Primary users:** AI/ML Engineer.

**Web app handles:**

- Evaluation setup wizard.
- Model and dataset selection, defaulting to shortlisted scenario candidates or all matching scenario models when no model selection exists.
- Metric and inference-parameter configuration.
- Credit estimate display and run confirmation.
- Status display, progress, result exploration, and retry/cancel actions where allowed.

**Backend handles:**

- Evaluation record creation and validation, including candidate model set source.
- Credit and tier-limit checks.
- Job queueing and asynchronous execution.
- Calling provider APIs for evaluation runs only, not proxying customer production inference.
- Per-sample result storage, scoring, failure handling, and retry behavior.
- Status transitions such as `queued`, `running`, `complete`, and `failed`.

### 3.7 Recommendations

**Primary users:** AI/ML Engineer, Engineering Leader.

**Web app handles:**

- Displaying the Performance, Budget, and Balanced recommendation cards.
- Showing rationale, trade-offs, cost projections, compliance status, and latency estimates.
- Approval, final model selection, override reason, and share flows.

**Backend handles:**

- Deterministic recommendation generation from preset matches or completed evaluation results.
- Selection of top candidates for each recommendation type.
- Rationale generation and metadata about excluded models.
- Saving chosen recommendation/final model selection and decision context for history and audit.

### 3.8 Sharing, Reports, and Decision History

**Primary users:** AI/ML Engineer, Engineering Leader, Finance User, Platform Lead.

**Web app handles:**

- Report request forms.
- Evaluation sharing UI.
- Decision history timeline, filters, and detail screens.
- Download links and report status display.

**Backend handles:**

- Report generation jobs and file storage.
- PDF, CSV, and structured-data exports.
- Evaluation reports, financial reports, compliance reports, and decision audit reports.
- Immutable decision history with actor, timestamp, scenario preset, dataset version, models considered, recommendation rationale, and final model selection.
- Notifications when reports are ready.

### 3.9 FinOps and Billing

**Primary users:** Org Admin, Finance User, Platform Lead.

**Web app handles:**

- Billing settings, plan selection, checkout, customer portal links, invoices, subscription cancellation, add-ons, credit top-ups, and credit balance display.
- TCO dashboards, cost simulation forms, and guardrail configuration screens.

**Backend handles:**

- Billing account state, plans, subscriptions, Stripe integration, credits, add-ons, invoices or portal handoff, and webhook processing.
- Evaluation credit checks and deductions.
- Cost forecasts and TCO calculations.
- Cost guardrail enforcement during presets, evaluations, and recommendations.

### 3.10 Drift and New-Model Watch

**Primary users:** Platform Lead, Finance User, AI/ML Engineer.

**Web app handles:**

- Watch setup screens for alert types, thresholds, channels, escalation paths, schedules, and newly released scenario-matching model checks.
- Alert inbox and alert detail pages.
- Actions such as acknowledge, dismiss, re-evaluate, add challenger to model selection, or initiate switch workflow.

**Backend handles:**

- Scheduled drift scanning against selected evaluations and final model selections for scenario presets.
- Detecting economic, pricing, capability, deprecation, terms/compliance, workload drift, and newly released models that match the scenario.
- Alert creation, deduplication, status lifecycle, and notification delivery.
- Triggering re-evaluation when the user chooses that action.

### 3.11 Enterprise Governance

**Primary users:** Platform Lead, Engineering Leader, Org Admin.

**Web app handles:**

- Compliance policy configuration.
- Compliance dashboard and data residency screens.
- Governance audit trail browsing and filtering.
- SSO/SAML and RBAC configuration UI.
- Integration settings for API keys, webhooks, Slack, Jira, and notification channels.

**Backend handles:**

- Compliance policy enforcement across presets, evaluations, recommendations, and dashboards.
- Data residency filtering.
- Governance audit trail persistence.
- SSO/OIDC/SAML integration and role mapping where supported.
- Granular permission enforcement.
- API key hashing, webhook retry logic, and notification routing.

---

## 4. Release Scope Summary

### Tier 0: Platform Foundation

Foundation capabilities required before end-user feature work:

- Superadmin bootstrap.
- Database schema and migrations.
- RBAC roles and permissions.
- Global model registry seed.
- Organization, team, invite, membership, and project lifecycle.
- System settings and feature flags.
- Billing tiers and API keys.
- Audit log infrastructure.

### Tier 1: Team Plan / MVP

Core product experience:

- Onboarding and team invites.
- Browse and filter model registry.
- Create and manage scenario presets.
- Model selection candidate models and promote final model selections.
- Multi-dimensional model analysis.
- Performance, Budget, and Balanced recommendations.
- Upload and manage golden datasets.
- Run custom evaluations.
- Share and export evaluation results.
- View decision history.
- Manage organization users and roles.

### Tier 2: Platform / FinOps

Cost and continuous monitoring:

- TCO dashboard.
- Model cost simulation and forecasting.
- Cost guardrails.
- Scheduled drift/new-model watch and alerts.
- Financial report export.
- Multi-workload presets.
- Paid plans, evaluation credits, credit top-ups, subscription management, and optional drift add-on.

### Tier 3: Enterprise Governance

Compliance and enterprise control:

- Compliance policies.
- Compliance dashboard.
- Audit-ready reports.
- Governance audit trail.
- Data residency filtering.
- SSO/SAML or OIDC integration.
- Granular RBAC.
- API keys, webhooks, and notification integrations.

---

## 5. Key Data Objects

- **Organization:** Tenant boundary for users, teams, projects, billing, data, and audit.
- **Team:** Workspace inside an organization.
- **Project:** Scope for presets, datasets, evaluations, and decision history.
- **Model:** Registry entry containing provider, capabilities, pricing, benchmarks, latency, compliance, status, and data quality.
- **Provider:** Vendor metadata, regions, compliance, terms, and status.
- **Scenario Preset:** Saved scenario profile for an application need, including optional refinements, selected models, and final model selections.
- **Golden Dataset:** Versioned test data used for workload-specific evaluations.
- **Evaluation:** Run configuration, status, progress, linked scenario preset/dataset/model set, and final results.
- **Evaluation Result:** Per-sample, per-model response and scoring data.
- **Recommendation:** Performance, Budget, and Balanced output with rationale for a scenario candidate set.
- **Watch Configuration:** Schedule and thresholds for monitoring selected evaluations/final models against drift and newly released scenario-matching models.
- **Report:** Generated export with status, scope, file reference, and snapshot metadata.
- **Decision History Entry:** Durable record of what was selected, why, by whom, and using which evidence.
- **Audit Log:** Immutable record of governed actions and before/after state.
- **Drift Alert:** Watch event that may require acknowledgment, re-evaluation, model selection update, or model switch.

---

## 6. Backend Alignment Notes

- Evaluation creation should return quickly and enqueue backend work; the web app should not execute model calls directly.
- Report generation should be asynchronous; the web app should request a report and then poll or receive notification when ready.
- Registry refresh should be automated through configurable crawlers or ingestion jobs with run history and audit logs.
- Pricing should be periodically refreshed, not treated as real-time token-level pricing.
- The public API should let the frontend discover configuration needed for feature flags, filter options, tier limits, and enabled integrations.
- The public configuration endpoint should not require user auth in v1; organization APIs still need normal session, tenant, and RBAC enforcement.
- The platform evaluates candidate models for decision support; it must not become a production model inference gateway.

---

## 7. Module Map

- **Platform Admin:** Admin, system config, global registry management, platform health.
- **Tenant Lifecycle:** Organization, team, membership, invite.
- **Core Domain:** Project, preset, golden dataset, evaluation, model registry, recommendation engine, analysis.
- **Governance and Finance:** Compliance, drift, billing, report, audit.
- **Integration:** API keys, webhooks, notifications.
- **Background Worker:** Evaluation executor, registry refresher, drift scanner, report generator, alert sender, cleanup jobs.

Developers should keep this boundary in mind: the web app asks for work and displays outcomes; the backend validates, stores, executes, audits, and reports on the work.
