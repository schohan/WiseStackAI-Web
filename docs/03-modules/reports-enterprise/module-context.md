# Enterprise Reports and Integration Settings

Phase 5 adds synchronous, immutable report snapshots for Enterprise
organizations. A snapshot is inserted once into `reportSnapshots`; there are no
update or delete APIs. Generation requires `report.generate`, listing and
download require `report.export`, and every generation and download writes an
append-only audit event.

## Report types

- **Cost planning** captures assumptions, portfolio and workspace projections,
  observed test-run costs, alternatives, and WiseStack platform credits.
  Platform credits remain a distinct category and are never netted against
  projected inference or observed test costs.
- **Decision audit** captures the organization decision/governance audit trail.
- **Compliance conformity** captures current approved model posture and the policies
  used for benchmark.

Exports are JSON and CSV only. Generation is synchronous. PDF rendering,
background jobs, and object storage are explicitly out of scope.

## Routes

- `GET|POST /api/orgs/:orgId/reports`
- `GET /api/orgs/:orgId/reports/:reportId/download?format=json|csv`
- `/app/settings/reports`
- `/app/settings/integrations`

API-key management uses the existing organization API-key routes and enforces
`enableApiAccess` plus `apikey.create` / `apikey.revoke`. Webhook configuration
and recent delivery history use the Phase 4 routes and enforce
`enableWebhooks` plus `webhook.view` / `webhook.manage`.

## Deferred

SSO/SAML configuration, custom role editing, approval workflows, Slack OAuth,
and Jira integration remain deferred. Slack incoming webhook support is not
Slack OAuth. No implementation for these deferred capabilities is included in
this phase.
