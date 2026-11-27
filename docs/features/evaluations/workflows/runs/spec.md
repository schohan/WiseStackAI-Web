# Workflow: Runs

## Trigger and actor

A member with `evaluation.run` starts a run. Readers use `evaluation.read`.

## Steps

1. Validate dataset version, models, and credit balance.
2. Create the evaluation, then start it through the separate run endpoint. The Control Plane submits to the Execution Plane over HTTP.
3. Polling and optional evaluation callbacks reconcile progress and `evaluationResults`.
4. Decision history reads the finished recommendation.

## Invariants

- A run is org-scoped.
- The Control Plane stores the tenant record in MongoDB. The Python Execution Plane stores its job in a separate durable database.
- Cancelling a finished run does not delete results.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/evaluations` | List runs |
| POST | `/api/orgs/:orgId/evaluations` | Create evaluation |
| POST | `/api/orgs/:orgId/evaluations/:evaluationId/run` | Submit run and return 202 |
| DELETE | `/api/orgs/:orgId/evaluations/:evaluationId` | Cancel run |
| GET | `/api/orgs/:orgId/evaluations/:evaluationId` | Detail |
| GET | `/api/admin/ops/eval-runs` | Superadmin list |
| POST | `/api/admin/ops/eval-runs/:runId?action=cancel` | Superadmin cancel |

Internal callbacks stay under `/api/internal/evaluations/:runId/`.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/evaluations/workflows/runs/evaluation.service.ts` | Validate, credit guard, submit, reconcile, cancel |
| `apps/control-plane/src/lib/features/evaluations/workflows/runs/evaluation.schema.ts` | `evaluations` and `evaluationResults` |
| `apps/control-plane/src/lib/features/evaluations/workflows/runs/evaluation.repository.ts` | Persistence |
| `apps/control-plane/src/lib/features/evaluations/workflows/runs/decision-history.service.ts` | Decision history reads |
| `apps/control-plane/src/lib/modules/evaluation-backend-client/` | Execution Plane client. Stays a platform module |
| `apps/control-plane/src/pages/api/orgs/[orgId]/evaluations/` | Tenant routes |
