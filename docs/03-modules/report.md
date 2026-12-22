# Module: Report

## Purpose

Point-in-time report snapshots an org can keep and download as evidence: cost planning, decision
audit and compliance conformity.

## What it does

- Generates a snapshot synchronously in the request and inserts it once into `reportSnapshots`.
  There is no update or delete; a snapshot never changes after it is written.
- Lists the org's latest 100 snapshots (without payloads).
- Downloads one snapshot as JSON or CSV. CSV cells that start with `=`, `+`, `-` or `@` are prefixed
  with `'` to block formula injection.
- Audits every generation (`report.generate`) and download (`report.export`).

### Report types

| Type | Payload |
| --- | --- |
| `cost_planning` | Portfolio planning dashboard: per-project assumptions and workload profile (with where each number came from), projected economics, observed test-run costs, alternatives, and platform credits. Credits stay a separate category and are never netted against projected or observed costs. |
| `decision_audit` | The org's audit log entries (up to 10,000). |
| `compliance_conformity` | Current approved-model compliance posture and the org's policies. |

CSV rows are audit entries, approved models, or project projections, by type.

## Access

| Action | Permission |
| --- | --- |
| Generate | `report.generate` |
| List and download | `report.export` |

Both also need the `enableEnterpriseReports` flag (`lib/modules/report/report-access.ts`), which is
on for every plan by default; a superadmin can turn it off per org.

UI: **Settings → Reports** (`pages/app/settings/reports.astro`).

## Data

`reportSnapshots` (`lib/modules/report/report.schema.ts`):

```
{ _id, organizationId, type: "cost_planning" | "decision_audit" | "compliance_conformity",
  schemaVersion: 1, generatedAt, generatedBy, payload }
```

Indexes and the `report.*` role mappings come from migration
`lib/db/migrations/024-enterprise-reports.ts`.

## Routes

Folder: `pages/api/orgs/[orgId]/reports/`.

| Method | Route | Permission |
| --- | --- | --- |
| GET | `/reports` | `report.export` |
| POST | `/reports` (body `{ type }`) | `report.generate` |
| GET | `/reports/[reportId]/download?format=json\|csv` | `report.export` |

## Code map

| File | Role |
| --- | --- |
| `lib/modules/report/report.schema.ts` | Types and collection name |
| `lib/modules/report/report.service.ts` | Build payloads, insert, list, serialize JSON/CSV |
| `lib/modules/report/report-access.ts` | Feature flag check |
| `pages/api/orgs/[orgId]/reports/index.ts` | List and generate |
| `pages/api/orgs/[orgId]/reports/[reportId]/download.ts` | Download |

## Not built

- PDF output.
- Background generation and scheduled reports.
- A per-project decision brief (UC-1.20).
- Decision and exception registers.
- Retention or deletion of old snapshots.
