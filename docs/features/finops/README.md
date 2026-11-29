# Feature: FinOps

## Purpose

Projects workload cost and enforces warning-first guardrails when someone selects a model or an approved model.

## Non-goals

- Catalog prices belong to model registry.
- Subscription and credits belong to billing. Guardrails warn. They do not charge.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Planning | A member opens Planning or saves a workload profile | `workloadProfiles` stores the profile used for projections | `apps/control-plane/src/lib/features/finops/workflows/portfolio/` | [spec](workflows/planning/spec.md) |
| Guardrails | A member saves a policy, or a selection hits a limit | `costGuardrailPolicies` and `costGuardrailOverrides` record the warning and any override | Same folder. The module was one directory and was not split. | [spec](workflows/guardrails/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Model registry | Price inputs for a projection. |
| Billing | Plan and credits stay separate from these warnings. |
| Recommendation and matcher selection | Call the guardrail check before an approved model is saved. |

## Status

Moved.
