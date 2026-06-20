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
