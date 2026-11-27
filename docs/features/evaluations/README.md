# Feature: Evaluations

## Purpose

Runs a dataset against selected models, stores per-sample results, and keeps the decision history for that run.

## Non-goals

- Dataset storage is golden datasets. Synthesis of a dataset is golden synthesis.
- The Execution Plane client stays in `apps/control-plane/src/lib/modules/evaluation-backend-client/`.
- Scenario presets stay in `apps/control-plane/src/lib/modules/evaluation-scenarios/` and `apps/control-plane/src/lib/modules/presets/`.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Runs | A member starts or cancels an evaluation | `evaluations` and `evaluationResults` hold the run, progress, and scores | `apps/control-plane/src/lib/features/evaluations/workflows/runs/` | [spec](workflows/runs/spec.md) |

Decision history is the same folder (`decision-history.service.ts`). It reads finished runs. It is not a separate module.

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Golden datasets | Supplies samples. |
| Model collections | Can supply the model list. |
| Billing | Credit guard before submitting the run. |
| Drift | May start a re-evaluation from an alert. |

## Status

Moved.
