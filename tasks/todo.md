# Trials → Model Matcher (full rename + nav order)

## Plan
- [x] Apply identifier map (modules, types, clients, contracts)
- [x] Nav: Model Matcher before Evaluations
- [x] Routes/APIs + /trials redirects/aliases
- [x] Migration 018 (collection, flags, RBAC)
- [x] UI copy + docs
- [x] Tests/seeds + verify

## Review
- Workspace sub-nav: Overview → Model Matcher (gated) → Evaluations → …
- Canonical paths: `/app/workspaces/:id/model-matcher`, `/api/orgs/:orgId/model-matcher`, EP `/model-matcher/*`
- Legacy `/trials` redirects (app) and API re-exports kept
- Flag `enableModelMatcher`, RBAC `modelMatcher.read`/`run`, collection `modelMatchers`
- Migration 018 registered; contracts checksums regenerated
- Verified: routes/permissions/flow/mock/Python EP tests + contracts check
