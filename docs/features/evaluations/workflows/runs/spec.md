# Workflow: Runs

## Trigger and actor

A member with `evaluation.run` starts a run. Readers use `evaluation.read`.

## Steps

1. Validate dataset version, models, and credit balance.
2. Insert an `evaluations` row and enqueue the Execution Plane job.
3. Callbacks write progress and `evaluationResults`.
4. Decision history reads the finished recommendation.

## Invariants

- A run is org-scoped.
- The control plane stores the durable record. The Execution Plane holds the live worker job.
- Cancelling a finished run does not delete results.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/evaluations` | List runs |
| POST | `/api/orgs/:orgId/evaluations` | Create and enqueue |
| GET | `/api/orgs/:orgId/evaluations/:evaluationId` | Detail |
| GET | `/api/admin/ops/eval-runs` | Superadmin list |
| POST | `/api/admin/ops/eval-runs/:runId?action=cancel` | Superadmin cancel |

Internal callbacks stay under `/api/internal/evaluations/:runId/`.

## Code map

| File | Role |
| --- | --- |
| `src/lib/features/evaluations/workflows/runs/evaluation.service.ts` | Validate, credit guard, enqueue, cancel |
| `src/lib/features/evaluations/workflows/runs/evaluation.schema.ts` | `evaluations` and `evaluationResults` |
| `src/lib/features/evaluations/workflows/runs/evaluation.repository.ts` | Persistence |
| `src/lib/features/evaluations/workflows/runs/decision-history.service.ts` | Decision history reads |
| `src/lib/modules/evaluation-backend-client/` | Execution Plane client. Stays a platform module |
| `src/pages/api/orgs/[orgId]/evaluations/` | Tenant routes |
