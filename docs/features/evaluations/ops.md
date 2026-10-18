# Operations: Evaluations

## Trigger

A member starts a run from a workspace. Drift can also open a re-evaluation. Platform Ops lists cross-tenant runs at `/app/admin/ops`.

## Schedule

None for tenant runs. Drift's own scheduler may start a functional check that becomes an evaluation.

## Cancel

`POST /api/orgs/:orgId/evaluations/:evaluationId` cancel path, and `POST /api/admin/ops/eval-runs/:runId?action=cancel` for superadmin. Cancel is forwarded to the Execution Plane when a backend job exists.

## Failures

Status moves to `failed` or `cancelled` on the `evaluations` document. Partial per-model errors stay on the run. Credits already reserved follow the billing module's rules.
