# FinOps Workflow Planning — Implementation Status

## Phase 1 status

Implemented:

- Workspace settings can create and edit a tenant-scoped named base workload profile.
- Compare accepts an effective workload profile or named inline scenario and returns per-request, monthly, and annual projections.
- Model Matcher snapshots the effective named scenario on each run as decision evidence.
- Completed Model Matcher outputs expose observed tokens, observed test-run cost, and workload projections when registry pricing can be resolved.
- The current Model Matcher execution contract exposes aggregate `token_count`; observed costs therefore label the 50/50 input/output assumption. The domain and UI support separate input/output counts when the contract adds them.
- Evaluation, recommendation, and decision surfaces show observed test-run cost separately from per-request, monthly, and annual projected costs.
- Workload profile reads/writes retain organization scoping and existing RBAC checks (`preset.read`, `preset.update`, or `team.manage`).

## Remaining gaps

- The execution-plane Model Matcher contract does not yet return separate input/output token counts or provider-billed cost.
- Compare results are transient; the named workload itself is persisted, while Model Matcher run documents provide the durable decision-evidence snapshot.
- Only the base workspace scenario is editable in the Phase 1 UI; low/high scenarios remain supported by the API/domain.
