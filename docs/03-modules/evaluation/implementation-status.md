# Evaluations implementation status

Evaluations compare selected models against a versioned golden dataset. The [workflow spec](../../features/evaluations/workflows/runs/spec.md) maps the API entry points and code. The [job lifecycle](../../02-architecture/05-eval-pipeline.md) shows how work crosses the service boundary.

## Implemented

- Create an evaluation, estimate its credit cost, and submit it separately. Submission returns `202` with the run ID.
- Execute via the FastAPI Execution Plane or the local HTTP mock. Reconcile status and results via polling and optional callbacks.
- Read per-sample results, inspect traces, cancel an active run, and export CSV or JSON.
- Read and select available recommendations. Workspace users can accept a champion from an evaluation. The workflow also exposes evaluation lifecycle and drift watch routes.
- Inspect cross-tenant runs in Platform Ops.

## Source entry points

- [Tenant evaluation routes](../../../apps/control-plane/src/pages/api/orgs/[orgId]/evaluations/)
- [Evaluation service and repositories](../../../apps/control-plane/src/lib/features/evaluations/workflows/runs/)
- [Internal callbacks](../../../apps/control-plane/src/pages/api/internal/evaluations/)
- [Feature operations](../../features/evaluations/ops.md)
