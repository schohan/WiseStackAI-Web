# Module: Report

## Responsibility

Generates audit reports, compliance reports, financial reports, and evaluation exports as PDF/CSV — asynchronously via background worker.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/reports` | List generated reports |
| POST | `/api/orgs/:orgId/reports` | Request a new report generation |
| GET | `/api/orgs/:orgId/reports/:reportId` | Get report status and metadata |
| GET | `/api/orgs/:orgId/reports/:reportId/download` | Get pre-signed download URL for completed report |
| DELETE | `/api/orgs/:orgId/reports/:reportId` | Delete a generated report |

## Collections

This module reads across multiple collections but does not own a dedicated collection. Report metadata and file references can be stored in a lightweight `reports` collection or as part of audit logs.

| Collection | Access | Purpose |
| --- | --- | --- |
| `evaluations` | Read | Evaluation data for decision/audit reports |
| `evaluationResults` | Read | Per-sample scores for detailed reports |
| `presets` | Read | Preset data for decision context |
| `compliancePolicies` | Read | Compliance data for conformity reports |
| `auditLogs` | Read | Audit trail for governance reports |
| `billingAccounts` | Read | Financial data for cost reports |
| `stagedModels` | Read | Staged model data for cost breakdowns |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Background Worker (Report Generator) | Generates reports asynchronously |
| File Storage (S3/local FS) | Stores generated PDF/CSV files |
| Job Queue | Enqueues report generation jobs |
| Notification module | Notifies requester when report is ready |
| Audit module | Logs report generation requests |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `report.generate` | Request report generation |
| `report.export` | Download generated reports |

## Invariants

- Report generation is asynchronous. API returns `202 Accepted` with a report ID. Clients poll for completion or receive a notification.
- Report types:
  - **Decision Audit Report:** Chronological log of decisions, actors, data used, and rationale.
  - **Compliance Conformity Report:** Active deployments mapped to regulatory frameworks.
  - **Cost Impact Report:** Decisions and their financial impact over time.
  - **Evaluation Report:** Detailed evaluation results (also available via Evaluation module export).
- Generated files are stored in file storage, scoped to `{organizationId}/reports/{reportId}`.
- Reports are scoped to `organizationId` with optional filters: team, project, date range.
- Report generation is a Tier 2/3 feature — gated by tier-appropriate feature flags.
- Reports include immutable data snapshots — they reflect the state at generation time.

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/report/report.schema.ts` | Interfaces for report request and metadata |
| `apps/control-plane/src/lib/modules/report/report.service.ts` | Report request handling, status tracking |
| `apps/control-plane/src/lib/modules/report/generators/decision-audit.ts` | Decision audit report generator |
| `apps/control-plane/src/lib/modules/report/generators/compliance.ts` | Compliance conformity report generator |
| `apps/control-plane/src/lib/modules/report/generators/cost-impact.ts` | Cost impact report generator |
| `apps/control-plane/src/pages/api/orgs/[orgId]/reports/index.ts` | GET list, POST request |
| `apps/control-plane/src/pages/api/orgs/[orgId]/reports/[reportId]/index.ts` | GET status/metadata, DELETE |
| `apps/control-plane/src/pages/api/orgs/[orgId]/reports/[reportId]/download.ts` | GET download URL |

## Application Use Cases

- **UC-1.8:** Share and Export Evaluation Results
- **UC-2.6:** Export Financial Reports
- **UC-3.3:** Generate Audit-Ready Reports
