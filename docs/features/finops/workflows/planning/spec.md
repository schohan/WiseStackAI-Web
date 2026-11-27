# Workflow: Planning

## Trigger and actor

A member in an org with `enableTcoDashboard` opens Planning or saves a workload profile.

## Steps

1. `requireFinOpsPlanning` checks the flag.
2. Resolve the profile by scope: workspace, then team, then org.
3. Project cost from catalog prices and that profile.

## Invariants

- Profiles are tenant-scoped.
- A projection is not a credit charge and not an observed test-run cost.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/finops/guardrails` | Planning and guardrail payload for the org |
| GET | `/app/planning` | Planning screen |

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/finops/workflows/portfolio/workload-profile.service.ts` | Profile precedence and save |
| `apps/control-plane/src/lib/features/finops/workflows/portfolio/cost-projection.ts` | Projection math |
| `apps/control-plane/src/lib/features/finops/workflows/portfolio/portfolio-planning.service.ts` | Org planning aggregation |
| `apps/control-plane/src/lib/features/finops/workflows/portfolio/finops-access.ts` | Flag checks |
