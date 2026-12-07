# Benchmarks implementation status

Benchmarks compare selected models against a versioned golden dataset. The [workflow spec](../../features/benchmarks/workflows/runs/spec.md) maps the API entry points and code. The [job lifecycle](../../02-architecture/05-eval-pipeline.md) shows how work crosses the service boundary.

## Implemented

- Create a benchmark, estimate its credit cost, and submit it separately. Submission returns `202` with the run ID.
- Execute via the FastAPI Execution Plane or the local HTTP mock. Reconcile status and results via polling and optional callbacks.
- Read per-sample results, inspect traces, cancel an active run, and export CSV or JSON.
- Read and select available recommendations. Project members can accept an approved model from a benchmark (one current approved model per project and scenario). The workflow also exposes benchmark lifecycle and drift watch routes.
- Inspect cross-tenant runs in Platform Ops.

## Source entry points

- [Tenant benchmark routes](../../../apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/)
- [Benchmark service and repositories](../../../apps/control-plane/src/lib/features/benchmarks/workflows/runs/)
- [Internal callbacks](../../../apps/control-plane/src/pages/api/internal/benchmarks/)
- [Feature operations](../../features/benchmarks/ops.md)
