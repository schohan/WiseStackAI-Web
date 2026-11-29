# FinOps portfolio planning and guardrails

The customer-facing Planning page (`/app/planning`) is an organization-level
view available to users with `billing.view`. Guardrail editing additionally
requires `billing.manage`.

## Cost categories

- **Projected production cost** uses the effective workload profile and current
  model-registry token prices. Monthly and annual values are forecasts.
- **Observed test-run cost** is measured benchmark spend. It is never scaled
  into a production forecast.
- **WiseStack credits** are platform units and remain separate from provider
  inference dollars.

## Scoped guardrails

Policies support organization, team, and workspace scopes. Resolution order is
workspace, then team, then organization. Each policy can define:

- maximum projected monthly USD;
- maximum projected USD per request;
- preferred strategy (`balanced`, `lowest_cost`, or `highest_quality`).

Recommendation and approved model selection use warning-first enforcement. An
exceeding selection returns `409 COST_GUARDRAIL_WARNING`. Retrying with a
non-empty reason permits the selection and writes a tenant-scoped override
record plus an audit-log entry.

## APIs

- `GET /api/orgs/:orgId/finops/dashboard`
- `GET /api/orgs/:orgId/finops/guardrails`
- `GET /api/orgs/:orgId/finops/guardrails?include=overrides`
- `PUT /api/orgs/:orgId/finops/guardrails`

Optimization alternatives pass the workspace's current preset requirements.
Cross-workspace overlap signals identify shared approved models and task categories;
they do not assume provider volume discounts or claim savings.
