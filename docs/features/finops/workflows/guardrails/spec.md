# Workflow: Guardrails

## Trigger and actor

A member in an org with `enableCostGuardrails` saves a policy, or a selection path checks the active policy.

## Steps

1. `requireCostGuardrails` checks the flag.
2. Compare the projected cost to the policy.
3. A breach returns a warning. Proceeding writes `costGuardrailOverrides`.

## Invariants

- Guardrails warn first. They do not reject the selection by themselves.
- Overrides are stored with the actor.

## API

Guardrail reads and writes share the FinOps routes under `/api/orgs/:orgId/finops/`. The Planning screen hosts the controls.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/finops/workflows/portfolio/cost-guardrail.service.ts` | Policy check and override |
| `apps/control-plane/src/lib/features/finops/workflows/portfolio/cost-guardrail.schema.ts` | `costGuardrailPolicies` and `costGuardrailOverrides` |
| `apps/control-plane/src/lib/features/finops/workflows/portfolio/finops-access.ts` | `enableCostGuardrails` |

Code stays in `workflows/portfolio/` next to planning. The module was one folder.
