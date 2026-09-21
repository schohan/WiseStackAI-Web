# PRD docs: golden synthesis + Platform Ops

## Plan
- [x] Canonical product specs: `docs/00-product/golden-synthesis.md`, `docs/00-product/platform-ops.md`
- [x] PRD, user stories (UC-1.12, UC-0.6), personas, e2e, SYS collections
- [x] Module: golden-synthesis context + implementation-status; update dataset, admin, billing
- [x] LLM context, architecture, glossary, docs README

## Review
Documented user-facing golden synthesis (from documents / from contexts, review, commit, credits) and Superadmin Platform Ops (eval runs, synthesis jobs, execution plane, registry refresh) across PRD and module docs.

---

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
