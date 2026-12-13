# Benchmarks implementation status

Benchmarks compare selected models against a versioned golden dataset. The [workflow spec](../../features/benchmarks/workflows/runs/spec.md) maps the API entry points and code. The [job lifecycle](../../02-architecture/05-eval-pipeline.md) shows how work crosses the service boundary.

## Implemented

- Create a benchmark, estimate its credit cost, and submit it separately. Submission returns `202` with the run ID.
- Execute as a `benchmark_run` queue job in the TypeScript worker, with live models or the deterministic mock (`INFERENCE_MODE=mock`). The worker writes status, progress and results to MongoDB; the UI polls.
- Read per-sample results, inspect traces, cancel an active run, and export CSV or JSON.
- Read and select available recommendations. Project members can accept an approved model from a benchmark (one current approved model per project and scenario). The workflow also exposes benchmark lifecycle and drift watch routes.
- Inspect cross-tenant runs in Platform Ops.

## Source entry points

- [Tenant benchmark routes](../../../apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/)
- [Benchmark service and repositories](../../../apps/control-plane/src/lib/features/benchmarks/workflows/runs/)
- [Benchmark runtime (worker)](../../../apps/control-plane/src/lib/features/benchmarks/workflows/runtime/)
- [Feature operations](../../features/benchmarks/ops.md)
