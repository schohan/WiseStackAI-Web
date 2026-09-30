# Reports Enterprise Implementation Status

Status: implemented for Phase 5.

- Immutable, organization-scoped report snapshots: cost planning, decision
  audit, and compliance conformity.
- Synchronous generation with `report.generate`.
- Audited JSON/CSV downloads with `report.export`.
- Enterprise feature gating through `enableEnterpriseReports`.
- API-key management and webhook configuration/delivery history under
  integration settings, with feature and permission enforcement.
- Migration 024 creates report indexes and backfills the new RBAC mappings.

Not implemented: PDF, asynchronous generation, object storage, SSO/SAML
configuration, custom roles, approvals, Slack OAuth, and Jira integration.
