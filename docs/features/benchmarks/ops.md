# Operations: Benchmarks

## Trigger

A member starts a run from a project. Drift can also open a re-benchmark. Platform Ops lists cross-tenant runs at `/app/admin/ops`.

## Schedule

None for tenant runs. Drift's own scheduler may start a functional check that becomes a benchmark.

## Cancel

`DELETE /api/orgs/:orgId/benchmarks/:benchmarkId` cancel path, and `POST /api/admin/ops/eval-runs/:runId?action=cancel` for superadmin. Both set the run's queue job cancel flag; the worker stops within a few seconds and marks the run cancelled. A job still waiting is cancelled at once.

For backend readiness, leases, and stuck jobs, see [operations](../../02-architecture/04-infrastructure.md#triage-a-stuck-job).

## Failures

Status moves to `failed` or `cancelled` on the `benchmarks` document. Partial per-model errors stay on the run. Credits already reserved follow the billing module's rules.
