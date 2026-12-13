# FinOps Workflow Planning — Implementation Status

## Phase 1 status

Implemented:

- Workspace settings can create and edit a tenant-scoped named base workload profile.
- Compare accepts an effective workload profile or named inline scenario and returns per-request, monthly, and annual projections.
- Quick Compare snapshots the effective named scenario on each run as decision evidence.
- Completed Quick Compare outputs expose observed tokens, observed test-run cost, and workload projections when registry pricing can be resolved.
- The current Quick Compare execution contract exposes aggregate `token_count`; observed costs therefore label the 50/50 input/output assumption. The domain and UI support separate input/output counts when the contract adds them.
- Benchmark, recommendation, and decision surfaces show observed test-run cost separately from per-request, monthly, and annual projected costs.
- Workload profile reads/writes retain organization scoping and existing RBAC checks (`preset.read`, `preset.update`, or `team.manage`).

## Remaining gaps

- Quick Compare records separate input/output token counts and provider-reported cost only when the provider returns them in its usage; otherwise cost projections split the total token count evenly and say so in their assumptions.
- Compare results are transient; the named workload itself is persisted, while Quick Compare run documents provide the durable decision-evidence snapshot.
- Only the base workspace scenario is editable in the Phase 1 UI; low/high scenarios remain supported by the API/domain.
