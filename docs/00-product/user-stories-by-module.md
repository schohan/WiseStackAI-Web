# User stories by module

The one list of product stories and their status, checked against the code on 2026-12-13. Requirements for stories that are not built yet (and the workflows they serve) are in [product-requirements-document-v3.md](product-requirements-document-v3.md). System prerequisites (SYS-1 to SYS-12) are in [system-use-cases.md](system-use-cases.md). E2E scenarios (F-n) are in [e2e-test-scenarios.md](e2e-test-scenarios.md). Personas are in [personas.md](personas.md).

**Status:** **Built** · **Partial** (what is missing follows) · **Not built**.

**ID ranges:** UC-0.x platform and admin, UC-1.x core product, UC-2.x cost and drift, UC-3.x governance, UC-P.x purchase. These were early release tiers (T0 to T3). They are delivery groupings only: every plan gets every feature, and only drift watch waits on a release flag (`enableDriftMonitoring`, off by default). Plans and flags: `lib/features/billing/workflows/accounts/plan-config.ts`, `lib/modules/organization/organization.schema.ts`.

Stories marked *(v3)* came from PRD v3 and are listed here once built or partly built.

---

## 1. Platform and tenant admin

| ID | Story | Status |
| --- | --- | --- |
| UC-0.1 | As **Superadmin**, I create a customer org (plan, limits) and invite its Org Admin. | Built |
| UC-0.5 | As **Superadmin**, I view and edit a tenant, suspend it (with reason) or reactivate it, and add credits; suspension blocks its users until reactivated. | Built |
| UC-0.2 | As **Superadmin**, I maintain the global model registry (provider sources, scheduled refresh jobs, staged models). | Built |
| UC-0.3 | As **Superadmin**, I monitor platform health and drill into issues. | Partial: health API, logs and Ops overview; no health dashboard page |
| UC-0.6 | As **Superadmin**, I use Platform Ops to inspect and cancel jobs across tenants ([platform-ops.md](platform-ops.md)). | Built |
| UC-0.4 | As **Superadmin**, I manage plans and billing across orgs. | Built (tenant Billing tab, admin spend) |
| — | As **Superadmin**, I assume an organization to see the app as it does. | Built (not audit-logged; no user impersonation) |
| — | As **Superadmin**, I manage other superadmin accounts. | Partial: list only |

## 2. Organization, teams and members

| ID | Story | Status |
| --- | --- | --- |
| UC-1.1 | As **Org Admin**, I complete onboarding, create teams and invite users with roles. | Built |
| SYS-6 | As **Org Admin**, I create teams and add or remove team members. | Built; team invites cannot be declined |
| SYS-7 | Invites use secure tokens, expire, and respect seat limits. | Built |
| UC-0.10 *(v3)* | As **Org Admin**, invites are emailed, can be re-sent and revoked, and show send status. | Built |
| UC-1.10 | As **Org Admin**, I change roles, deactivate, reactivate, remove and restore members; removal revokes sessions; the last Org Admin is protected. | Built |
| UC-1.11 | As a **user**, I delete my account and can restore it at next sign-in while eligible. | Built |

## 3. Model registry and comparison

| ID | Story | Status |
| --- | --- | --- |
| UC-1.2 | As **Engineer**, I find models from a scenario, then browse, search, sort and open model profiles in the registry. | Built |
| UC-1.4 | As **Engineer**, I compare selected models on quality, cost, latency and fit. | Built (Compare, model collections) |
| UC-1.16 *(v3)* | As a **first-time user**, the tools hand off to each other inside a project. | Partial: Quick Compare winner → benchmark shortlist; no journey strip, no Compare → shortlist |

## 4. Projects

| ID | Story | Status |
| --- | --- | --- |
| SYS-8 / UC-1.3 | As **Engineer**, I create a project for a use case and set its compliance requirements. Each Quick Compare and benchmark picks its own scenario; the project keeps one approved model per scenario. | Built |
| UC-1.14 | As **Engineer**, I keep prompts in the project, set a default, and use them in Quick Compare, single-model tries and benchmarks ([`docs/03-modules/prompts.md`](../03-modules/prompts.md)). | Built |
| UC-1.15 *(v3)* | As **Engineer**, the project overview shows the next step and a checklist of done and remaining steps. | Built |
| UC-2.7 | As **Platform Lead**, I see projects across teams with projected cost and cheaper alternatives. | Built (Planning) |

## 5. Golden datasets

| ID | Story | Status |
| --- | --- | --- |
| UC-1.6 | As **Engineer**, I add versioned golden datasets to a project by upload, sample copy or synthesis. | Built |
| UC-1.12 | As **Engineer**, I draft goldens from documents or pasted text, review and edit them, then save a dataset (credits charged on save) or cancel ([golden-synthesis.md](golden-synthesis.md)). | Built |
| UC-1.22 *(v3)* | As **Security Reviewer**, datasets and synthesis input are scanned for personal data and secrets; I can mask, exclude or acknowledge findings, and org policy can require a clean scan. | Built |

## 6. Benchmarks, recommendations and decisions

| ID | Story | Status |
| --- | --- | --- |
| UC-1.7 | As **Engineer**, I run a benchmark in the background on a project's shortlist, dataset and prompt version, follow its status, and read results and traces. | Built |
| UC-1.5 | As **Engineer / Leader**, I get Performance, Budget and Balanced recommendations with reasons, and propose one. | Built |
| UC-1.18 *(v3)* | As **Engineering Leader**, a proposed model is approved, rejected, sent back for changes or withdrawn; approval sets the approved model; the org chooses approvers, whether approval is required and whether self-approval is allowed. | Built |
| UC-1.19 *(v3)* | As a **reviewer**, I comment on a decision in threads, @mention members and resolve threads. | Built |
| UC-1.9 | As **Engineer / Leader**, I search decision history. | Built (per project on the Decide stage; org-wide API) |
| UC-1.8 / UC-1.20 *(v3)* | As **Engineer / Leader**, I share benchmark results in the app, export them, and export a decision brief. | Partial: results export CSV/JSON, brief Markdown/JSON; no PDF |
| UC-1.21 *(v3)* | As **Platform Lead**, runs show a credit estimate and spending stays within caps. | Partial: estimates and projected-cost guardrails; no credit caps per team or project |
| — | As **Leader**, I see a dashboard of activity and decisions. | Partial: home dashboard; no portfolio view with approval and drift state |

## 7. Billing and purchase

| ID | Story | Status |
| --- | --- | --- |
| — | As **Org Admin**, I see plan, usage and limits, and upgrade. | Built |
| UC-P.1–P.5 | Self-serve upgrade, credit balance and top-up (with auto top-off), drift add-on, payment method and invoices (Stripe portal), cancel or downgrade. | Built |

## 8. Cost and guardrails

| ID | Story | Status |
| --- | --- | --- |
| UC-2.1 | As **Finance / Leader**, I see projected cost by project and actual spend. | Partial: no breakdown by provider over time |
| UC-2.2 | As **Finance / Engineer**, I model cost with workload profiles (volumes, token mix), as an estimate with a low and high range, from test runs, or from real usage (typed totals or a provider's usage CSV). | Built |
| UC-2.3 | As **Platform Lead**, I set cost guardrails at org, team and project scope and handle overrides with a reason. | Built; checked against the current estimate and price at approval |
| UC-2.14 *(v3)* | As **Finance**, I enter volumes and our negotiated prices. | Partial: workload profiles; no price overrides |
| UC-2.6 | As **Finance**, I export a financial report. | Partial: cost-planning report as CSV/JSON |

## 9. Drift

All drift stories sit behind the `enableDriftMonitoring` release flag, which is off by default.

| ID | Story | Status |
| --- | --- | --- |
| UC-2.4 | As **Platform Lead**, I turn on a scheduled watch for a project's approved models with a canonical dataset. | Built |
| UC-2.10 *(v3)* | The scanner finds price, capability, terms and deprecation changes and new matching models, and respects compliance policy. | Built; no quality-regression signal |
| — | As **Engineer**, I watch a comparison's chosen model and hear when its answer to my prompt changes. | Built |
| UC-2.5 | As **Engineer / Finance / Platform Lead**, I acknowledge, dismiss or re-evaluate an alert, or add a new model as a challenger. | Built |
| UC-2.12 *(v3)* | The stored golden dataset is re-run on a schedule against the approved model and challengers. | Partial: functional re-check with challengers; no regression thresholds |

## 10. Compliance

| ID | Story | Status |
| --- | --- | --- |
| UC-3.1 / UC-3.10 *(v3)* | As **Platform Lead**, I set org compliance policies (HIPAA, GDPR, SOC 2) that filter models in projects, Quick Compare, benchmarks and drift. | Built; no team or template scope |
| UC-3.5 | As **Platform Lead**, I restrict models by allowed and denied regions. | Built |
| UC-3.2 | As **Platform Lead / Leader**, I see org compliance posture. | Built (Governance settings, compliance report) |
| — | As **Org Admin**, I limit which model creators and hosts the org may use. | Built (Model access) |

## 11. Audit and reports

| ID | Story | Status |
| --- | --- | --- |
| UC-3.4 / UC-3.12 *(v3)* | As **Leader / Platform Lead / Org Admin**, I search the org's append-only audit log and export it as CSV or JSON. | Built |
| — | As **Superadmin**, I read audit entries across tenants. | Built |
| UC-3.3 / UC-3.13 *(v3)* | As **Leader / Compliance Reviewer**, I generate cost-planning, decision-audit and compliance reports. | Partial: JSON/CSV snapshots; no PDF, no schedule |

## 12. API keys and integrations

| ID | Story | Status |
| --- | --- | --- |
| SYS-11 | API keys (system or organization scope), hashed, shown once. | Built |
| UC-3.8 / UC-3.14 *(v3)* | As **Org Admin**, I register signed webhooks (generic or Slack incoming) for drift, benchmark, decision and credit events, with delivery log, test send and retries. | Built; no Jira, no Slack app |
| UC-2.11 *(v3)* | As an **owner or approver**, I get notifications in the app and by email, sent to the people involved, and can mute event types. | Partial: no Microsoft Teams |
| UC-3.6 / UC-3.15 | Org SSO/SAML. | Not built |
| UC-3.7 / UC-3.16 | Custom roles. | Not built |

## 13. Cross-cutting

- **Isolation:** every org route checks membership and every tenant query carries `organizationId`.
- **Background work:** benchmarks, Quick Compare, quick prompts, synthesis and registry refresh run as jobs in the MongoDB job queue ([05-eval-pipeline.md](../02-architecture/05-eval-pipeline.md)).

---

## Not built (requirements in PRD v3)

UC-0.8 and UC-0.9 organization provider connections; UC-1.17 project templates; UC-1.23 dataset retention; UC-1.24 dataset quality score; UC-2.13 delta report with Switch / Keep / Snooze; UC-2.15 savings proposals; UC-2.16 portfolio dashboard (beyond Planning); UC-2.17 CI gate; UC-3.11 policy exceptions; UC-3.15 SSO/SAML; UC-3.16 custom roles.
