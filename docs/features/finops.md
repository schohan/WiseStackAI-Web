# Feature: FinOps

## Purpose

Projects production cost from a workload profile (an estimate, or real usage someone enters) and catalog prices, shows an org-wide planning view, and applies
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
   - **Starting numbers:** a plan that still holds any of the form's figures (`lib/find/workload-defaults.ts`) is
     labelled, because its cost is a placeholder.
   - **Range:** when a plan has a low or high volume, the monthly cost is also shown at each end. A missing end uses
     the expected volume.
   - **Cheaper alternatives:** up to three models from the whole active registry that the organization allows, meet
     every project requirement, cost less, and score at least as high on the published intelligence index. An approved
     model with no published score gets no suggestions. Batch, free and
     zero-priced listings are left out.
2. `GET finops/workload-profiles` (`project.read`) returns the effective profile and, for a project, `measuredTokens`:
   the mean input and output tokens per answer in its last 10 live benchmark runs (only the approved models' answers
   when there are some), or in its last 10 live comparisons when it has no benchmark figures. Sample runs never count.
   The form offers them; nothing is applied until someone saves.
3. `PUT finops/workload-profiles` saves a profile. `scope` is `organization | team | project`; a project profile
   needs `project.update`, the others need `team.manage`. `sources` records where each number came from (`default`,
   `estimate`, `measured`, or `usage` for production totals someone entered; requests are never measured). A save without it clears the old labels. The low volume must
   not be above the expected one, nor the high volume below it.
4. The effective profile resolves project, then team, then organization.

**Real usage.** The form in the project's settings (`components/finops/UsageImport.svelte`) also works the three numbers
out from production totals: typed in, or added up from a provider's usage CSV (`lib/find/usage-export.ts`). The file is
read in the browser and never uploaded. Providers don't document their column names, so columns are matched by what they
say, and the totals are shown for checking first. What the file doesn't say (Anthropic's may have no request count;
monthly rows don't say how many days they cover) is left for the person to fill in. 28 to 31 days counts as a month;
other periods are scaled to 30 days. Cached input counts at the full input price, so the cost can be too high.

Quick compare snapshots the effective profile on each run as decision evidence. When a provider reports only a
total token count, projections split it evenly between input and output and say so in their assumptions.

The estimate is also asked for where it is needed (`components/finops/WorkloadPrompt.svelte`): setting a cost limit on
Planning, submitting a model for approval (from a run or a comparison), and a watch that has cheaper-model alerts on. It
shows only when the project has no plan or its request volume is still the starting number, it never blocks the action,
and it saves a project plan. Someone without `project.update` is told to ask for one (`canEdit` in the `GET`).

### Guardrails

Trigger: an admin saves a policy, or a selection path calls `CostGuardrailService.enforceSelection`.

1. `GET finops/guardrails` (`billing.view`) reads policies; `?include=overrides` also needs `billing.manage`.
   `PUT finops/guardrails` (`billing.manage`) saves a policy. Both need the `enableCostGuardrails` flag.
2. A policy has a scope (`organization | team | project`), and optional `maxProjectedMonthlyUsd` and
   `maxCostPerRequestUsd`. The effective policy resolves project, then team, then organization.
3. `enforceSelection` works out the model's cost from the plan and registry price as they are now; the costs passed in
   are used only when that can't be done. A submitted decision records the same figures. It returns no warnings if the
   flag is off or no policy applies. If the projected cost exceeds the policy and no `overrideReason` is given, it
   throws `CostGuardrailWarningError`; routes return 409 `COST_GUARDRAIL_WARNING` with the warnings.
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
| `workloadProfiles` | write | Scoped request volume, token mix, low/base/high scenarios and number sources |
| `costGuardrailPolicies` | write | Scoped thresholds |
| `costGuardrailOverrides` | write | Reason, actor, model and warnings for each override |
| `projects`, `benchmarks`, `benchmarkResults`, `quickCompares`, model registry, billing account | read | Planning inputs |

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
| `lib/features/finops/workflows/portfolio/measured-tokens.ts` | Average tokens from live runs |
| `lib/features/finops/workflows/portfolio/cost-guardrail.service.ts` | Policies, `enforceSelection`, overrides |
| `lib/find/usage-export.ts` | Reads a usage CSV and turns totals into a monthly plan |
| `lib/find/workload-plan.ts` | When to ask for an estimate, and what the answer saves |
| `lib/features/finops/workflows/portfolio/finops-access.ts` | Flag checks |
| `pages/api/orgs/[orgId]/finops/` | Routes |

## Not built

- A live connection to production. Real usage is entered by hand or from a CSV and does not update itself.
- Cached-token prices: cached input counts at the full input price.
- A request volume per scenario; a project's plan is split evenly between its approved models.
- Different token counts for low and high (the API accepts them; the form varies the volume only, and saving it
  replaces them with the expected ones).
