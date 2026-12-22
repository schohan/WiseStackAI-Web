# Feature: FinOps

## Purpose

Projects production cost from a workload profile and catalog prices, shows an org-wide planning view, and applies
warning-first cost guardrails when someone selects a model.

Non-goals:

- Catalog prices belong to [model registry](model-registry.md).
- Plans and credits belong to [billing](billing.md). Guardrails warn; they never charge.
- Credit spend reports are [spend](spend.md).

Three cost kinds are kept apart: projected production cost (workload profile × registry token prices; monthly and
annual are forecasts), observed test-run cost (measured benchmark or quick-compare spend, never scaled into a
forecast), and WiseStack credits (platform units).

All code is in one folder, `lib/features/finops/workflows/portfolio/`.

## Workflows

### Planning

Trigger: a member opens `/app/planning` (`pages/app/planning.astro`) or saves a workload profile.

1. `GET finops/dashboard` (`billing.view`, flag `enableTcoDashboard`) calls `PortfolioPlanningService.getDashboard`:
   per-project projected monthly and annual cost, observed test-run cost, platform credits and cheaper alternatives.
   - **Approvals:** every current approval counts once per scenario (replaced and archived ones don't). The project's
     request volume is split evenly between them. If any of them has no known price, the project has no total.
   - **Test-run cost:** only runs that called a provider. Sample (mock) runs are left out.
   - **Starting numbers:** a plan that still holds the form's figures (`lib/find/workload-defaults.ts`) is labelled,
     because its cost says nothing about the project.
   - **Cheaper alternatives:** up to three models from the whole active registry that the organization allows, meet
     every project requirement, cost less, and score at least as high on the published intelligence index. An approved
     model with no published score gets no suggestions. Batch, free and
     zero-priced listings are left out.
2. `GET finops/workload-profiles` (`project.read`) returns the effective profile.
3. `PUT finops/workload-profiles` saves a profile. `scope` is `organization | team | project`; a project profile
   needs `project.update`, the others need `team.manage`.
4. The effective profile resolves project, then team, then organization.

Quick compare snapshots the effective profile on each run as decision evidence. When a provider reports only a
total token count, projections split it evenly between input and output and say so in their assumptions.

### Guardrails

Trigger: an admin saves a policy, or a selection path calls `CostGuardrailService.enforceSelection`.

1. `GET finops/guardrails` (`billing.view`) reads policies; `?include=overrides` also needs `billing.manage`.
   `PUT finops/guardrails` (`billing.manage`) saves a policy. Both need the `enableCostGuardrails` flag.
2. A policy has a scope (`organization | team | project`), and optional `maxProjectedMonthlyUsd` and
   `maxCostPerRequestUsd`. The effective policy resolves project, then team, then organization.
3. `enforceSelection` returns no warnings if the flag is off or no policy applies. If the projected cost exceeds
   the policy and no `overrideReason` is given, it throws `CostGuardrailWarningError`; routes return
   409 `COST_GUARDRAIL_WARNING` with the warnings.
4. Retrying with a non-empty reason writes a `costGuardrailOverrides` record and a `finops.guardrail.override`
   audit entry, and the selection proceeds.

Callers: benchmark recommendation select, approval proposal and decision without benchmark
(`benchmark.service.ts`), and `lib/modules/recommendation-engine/recommendation.service.ts`.

## Access

| Check | Routes | Enforced by |
| --- | --- | --- |
| `billing.view` + `enableTcoDashboard` | `GET finops/dashboard` | `pages/api/orgs/[orgId]/finops/dashboard.ts` |
| `project.read` / `project.update` / `team.manage` + `enableTcoDashboard` | `GET/PUT finops/workload-profiles` | `pages/api/orgs/[orgId]/finops/workload-profiles.ts` |
| `billing.view` (read), `billing.manage` (write, overrides) + `enableCostGuardrails` | `finops/guardrails` | `pages/api/orgs/[orgId]/finops/guardrails.ts` |

A flag that is off returns 403 `FEATURE_DISABLED`. Flag checks are `requireFinOpsPlanning` and
`requireCostGuardrails` in `lib/features/finops/workflows/portfolio/finops-access.ts`.

## Data

| Collection | Access | Holds |
| --- | --- | --- |
| `workloadProfiles` | write | Scoped request volume, token mix and low/base/high scenarios |
| `costGuardrailPolicies` | write | Scoped thresholds |
| `costGuardrailOverrides` | write | Reason, actor, model and warnings for each override |
| `projects`, `benchmarks`, model registry, billing account | read | Planning inputs |

## Config and flags

- `enableTcoDashboard` (Planning) and `enableCostGuardrails` (Cost Guardrails): system config flags, on for every
  plan. No FinOps env var.

## Operations

- No schedule and nothing to cancel; every action is a request.
- Failures: a flag off returns 403 and writes nothing. A guardrail breach returns 409 until a reason is given.
- Where to look: `costGuardrailOverrides` and the audit log for overrides.

## Code map

| Path | Role |
| --- | --- |
| `lib/features/finops/workflows/portfolio/portfolio-planning.service.ts` | Planning dashboard |
| `lib/features/finops/workflows/portfolio/cost-projection.ts` | Projection math |
| `lib/features/finops/workflows/portfolio/workload-profile.service.ts` | Profile precedence and save |
| `lib/features/finops/workflows/portfolio/cost-guardrail.service.ts` | Policies, `enforceSelection`, overrides |
| `lib/features/finops/workflows/portfolio/finops-access.ts` | Flag checks |
| `pages/api/orgs/[orgId]/finops/` | Routes |

## Not built

- Real production traffic: nothing here is measured from production. Volumes come from the workload plan.
- A request volume per scenario; a project's plan is split evenly between its approved models.
- UI for editing low and high scenarios (the API accepts them; the UI edits base only).
