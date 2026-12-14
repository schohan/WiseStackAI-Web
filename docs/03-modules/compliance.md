# Module: Compliance

## Purpose

Org-wide compliance policies (frameworks and processing regions) that decide which models can be used, plus a posture view of the models the org has approved.

## What it does

- A policy names frameworks (`HIPAA`, `GDPR`, `SOC2`), `allowedRegions`, `deniedRegions`, and a status (`active` or `inactive`). `unknownBehavior` is always `manual_review`.
- `evaluateModelCompliance` (`lib/modules/compliance/policy-evaluator.ts`) checks a model against all active policies and returns `compliant`, `noncompliant` or `manual_review` with reasons:
  - a framework the model marks `false` fails; a missing value needs manual review;
  - a model or provider region in `deniedRegions` fails;
  - with an `allowedRegions` list, a region outside it fails and no region data needs manual review.
- Only `compliant` models pass. `filterModels` drops the rest from candidate lists; `assertModelsAllowed` throws `CompliancePolicyViolationError`, which run routes answer with 400 `MODELS_OUTSIDE_COMPLIANCE_POLICY` (`lib/modules/model-access/model-refusal.ts`).
- Enforced in Quick Compare, benchmarks (shortlists and runs), drift scans and functional re-checks, quick prompts, project model matching and reports.
- Posture (`GET /compliance`): the latest approved model per project, each evaluated against current policies, with counts per decision.
- Policy create, update and delete are audited (`compliance.policy_create`, `_update`, `_delete`).
- UI: **Settings → Governance** (`components/governance/GovernanceDashboard.svelte`).

## The split with model access

Which creators and hosting providers an org may use is not a compliance policy. It is org model access (`lib/modules/model-access/`), stored at `organizations.settings.modelAccess` and edited at **Settings → Model access** (`pages/app/settings/model-access.astro`, `PUT /api/orgs/[orgId]/model-access`, `org.manage`). The model filter (`lib/find/model-filter.ts`) applies three layers:

1. Org model access (creators and hosts). Hard; enforced on the server.
2. The project's compliance requirements. Hard; enforced on the server.
3. The scenario's discovery task. Soft; pickers only.

Compliance policies apply on top of these, in the services listed above. `modelRefusal` maps all three refusals (`MODELS_OUTSIDE_ORG_ACCESS`, `MODELS_OUTSIDE_PROJECT_REQUIREMENTS`, `MODELS_OUTSIDE_COMPLIANCE_POLICY`) to a 400.

## Access

- `compliance.view`: dashboard, list and read policies. `compliance.configure`: create, update, delete.
- Policy routes also need the `enableCompliancePolicies` flag; the dashboard needs `enableComplianceDashboard` (`lib/modules/compliance/compliance-access.ts`, 403 `FEATURE_DISABLED`). Both flags are on for every plan.
- Role holders: see the [permission inventory](./rbac/permission-and-flag-inventory.md).

## Data

`compliancePolicies`, scoped by `organizationId`. Reads model and provider compliance fields from the registry, and approved models from `benchmarks`.

## Routes

Folder: `pages/api/orgs/[orgId]/compliance/`.

| Method | Route | Permission |
| --- | --- | --- |
| GET | `/compliance` | `compliance.view` |
| GET, POST | `/compliance/policies` | view / configure |
| GET, PUT, DELETE | `/compliance/policies/[policyId]` | view / configure |

## Code map

| Path | Role |
| --- | --- |
| `lib/modules/compliance/compliance.schema.ts` | Policy document, frameworks, errors |
| `lib/modules/compliance/compliance.repository.ts` | `compliancePolicies` access |
| `lib/modules/compliance/compliance.service.ts` | CRUD, `filterModels`, `assertModelsAllowed`, `getPosture` |
| `lib/modules/compliance/policy-evaluator.ts` | Pure evaluator |
| `lib/modules/compliance/compliance-access.ts` | Feature flag checks |
| `lib/modules/model-access/` | Org model access lists and run refusals |

## Not built

- Presets or templates for policies.
- Team or project scope for policies (they are org-wide).
- Versioned policies.
- An alert when an approved model becomes non-compliant (posture shows it only when viewed).
- Policy exceptions (UC-3.11).
- Policy enforcement in collections and catalog browse.
