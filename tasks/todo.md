# Admin Ops UI — Execution Plane Visibility

## Plan
- [x] Add `/admin/*` list/detail routes to Python execution plane (+ mock parity)
- [x] Store eval submit payload in job registry for admin inspection
- [x] Web `ops.service.ts` — cross-tenant eval runs + synthesis jobs + EP proxy
- [x] Web API routes under `/api/admin/ops/*`
- [x] Admin UI at `/app/admin/ops` with overview, eval runs, synthesis, execution plane tabs
- [x] Add nav item in AppLayout

## Review
Built superadmin ops dashboard for production support: control-plane job records merged with live execution-plane state, payload/trace inspection, and cancel actions.

## Registry refresh worker (2026-06-29)
- [x] `registryRefreshJobs` Mongo collection + migration 013
- [x] OpenRouter ingestion worker upserts `providers` + `stagedModels`
- [x] Ops APIs: list, trigger, detail, cancel under `/api/admin/ops/registry-refresh-jobs`
- [x] Ops UI tab with trigger button, history table, detail drawer
- [x] Unit tests for OpenRouter → staged model mapping

## Eval detail UI (2026-06-23)
- Overview tab: status breakdown by eval/synthesis status, recent eval runs table, in-memory queue table
- Eval runs tab: workspace, completed time, explicit View action
- Detail drawer: tabular control/execution plane fields with modal drill-down for JSON (config, trace, results)
