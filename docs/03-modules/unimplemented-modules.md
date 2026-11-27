# Unimplemented Modules

Modules that have design specifications in `docs/03-modules/` but no code implementation in `apps/control-plane/src/lib/modules/` or `apps/control-plane/src/pages/api/`.

Implemented capabilities are documented in [Drift](../features/drift/README.md) and [Prompts](prompts/implementation-status.md).

## Summary

| Module | Design Spec | Tier | Blocked Workflows | Priority |
| --- | --- | --- | --- | --- |
| **Compliance** | `docs/03-modules/compliance/module-context.md` | Tier 3 (Enterprise) | UC-3.1, UC-3.2, UC-3.5; Platform Lead 1.1, 1.2, 4.1 | High (enterprise gate) |
| **Notification** | `docs/03-modules/notification/module-context.md` | Tier 2/3 | UC-2.5 (delivery), UC-3.8; Platform Lead 7.1 | Medium (enables Drift/Report) |
| **Report** | `docs/03-modules/report/module-context.md` | Tier 2/3 | UC-1.8, UC-2.6, UC-3.3; Platform Lead 4.3; Finance 5.1, 5.2 | Medium (CFO-ready) |
| **Webhook** | `docs/03-modules/webhook/module-context.md` | Tier 2/3 | UC-3.8; Platform Lead 7.1 | Medium (integration channel) |

---

## Compliance

### Design Reference
`docs/03-modules/compliance/module-context.md`

### Planned Capabilities
- Organization-wide compliance policies (HIPAA, GDPR, SOC2, EU AI Act, NIST AI RMF, custom)
- Data residency filtering and geographic dashboard
- Compliance dashboard with org-wide posture, compliance score per team/project, flagged items
- Automatic exclusion of non-compliant models from evaluations, presets, and recommendations
- Policy types: regulatory, data_residency, provider_restriction, custom

### Planned Routes
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/compliance` | Get compliance dashboard data |
| GET | `/api/orgs/:orgId/compliance/policies` | List compliance policies |
| POST | `/api/orgs/:orgId/compliance/policies` | Create policy |
| GET | `/api/orgs/:orgId/compliance/policies/:policyId` | Get policy details |
| PUT | `/api/orgs/:orgId/compliance/policies/:policyId` | Update policy |
| DELETE | `/api/orgs/:orgId/compliance/policies/:policyId` | Delete policy |
| GET | `/api/orgs/:orgId/compliance/residency` | Get data residency map |
| PUT | `/api/orgs/:orgId/compliance/residency` | Set allowed processing regions |

### Blocked User Flows
- **UC-3.1:** Configure Compliance Policies
- **UC-3.2:** View Compliance Dashboard
- **UC-3.5:** Configure Data Residency Filtering
- **Platform Lead Flow 1.1:** Configure Organization-Wide Compliance Policies
- **Platform Lead Flow 1.2:** Configure Data Residency Filtering
- **Platform Lead Flow 4.1:** View Compliance Dashboard

### Dependencies on Existing Modules
- **Preset module** — Design spec says Preset should filter by org compliance policies; currently Preset uses per-preset compliance requirements (hipaa, gdpr, soc2) from model registry only.
- **Model Registry module** — Reads model/provider compliance metadata; already supports compliance filtering at model level.
- **Audit module** — Has audit action types `compliance.policy_create`, `compliance.policy_update`, `compliance.policy_delete` (prepared, not yet used).
- **RBAC module** — Defines `compliance.configure`, `compliance.view` permissions.
- **DB migrations** — `compliancePolicies` collection and index exist in `001-init-schema.ts`.

---


## Notification

### Design Reference
`docs/03-modules/notification/module-context.md`

### Planned Capabilities
- Route platform alerts and events to delivery channels: in-app, email, Slack, Jira, webhooks
- In-app notifications with read/unread state
- User notification preferences (per-channel, per-event-type)
- Digest mode (batch notifications into scheduled summary)
- Async delivery via background worker with retry

### Planned Routes
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/notifications` | List in-app notifications |
| PUT | `/api/orgs/:orgId/notifications/:notificationId/read` | Mark as read |
| PUT | `/api/orgs/:orgId/notifications/read-all` | Mark all as read |
| GET | `/api/orgs/:orgId/notifications/preferences` | Get preferences |
| PUT | `/api/orgs/:orgId/notifications/preferences` | Update preferences |

Internal: `send(event)`, `sendToChannel(event, channel)` for other modules to invoke.

### Blocked User Flows
- **UC-2.5:** Receive and Act on Drift Alert (notification delivery)
- **UC-3.8:** Configure Integration Channels (Slack, Jira, etc.)
- **Platform Lead Flow 7.1:** Configure Integration Channels

### Dependencies on Existing Modules
- **Drift module** — Design spec: Drift alerts are primary notification sources. (Drift not implemented.)
- **Evaluation module** — Design spec: Evaluation completion triggers notifications. No notification calls in current evaluation code.
- **Billing module** — Design spec: Usage warnings and billing events trigger notifications. No notification calls in current billing code.
- **Webhook module** — Design spec: Notification delivers to webhook endpoints. (Webhook not implemented.)

*No implemented modules currently import or call a notification service.*

---

## Report

### Design Reference
`docs/03-modules/report/module-context.md`

### Planned Capabilities
- Async report generation via background worker
- Report types: Decision Audit, Compliance Conformity, Cost Impact, Evaluation Report
- Export as PDF/CSV with pre-signed download URLs
- Scoped by org, team, project, date range
- Immutable data snapshots at generation time

### Planned Routes
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/reports` | List generated reports |
| POST | `/api/orgs/:orgId/reports` | Request report generation (202 Accepted) |
| GET | `/api/orgs/:orgId/reports/:reportId` | Get status and metadata |
| GET | `/api/orgs/:orgId/reports/:reportId/download` | Get pre-signed download URL |
| DELETE | `/api/orgs/:orgId/reports/:reportId` | Delete report |

### Blocked User Flows
- **UC-1.8:** Share and Export Evaluation Results (PDF/CSV export)
- **UC-2.6:** Export Financial Reports
- **UC-3.3:** Generate Audit-Ready Reports
- **Platform Lead Flow 4.3:** Generate Audit-Ready Reports
- **Finance User Flow 5.1:** Export Financial Reports for CFO or Procurement
- **Finance User Flow 5.2:** Schedule Recurring Financial Reports

### Dependencies on Existing Modules
- **Evaluation module** — Has `getEvaluationReport()` for evaluation results; this is different from the Report module’s PDF/CSV export.
- **Notification module** — Design spec: Notifies requester when report is ready. (Notification not implemented.)
- **Audit module** — Design spec: Logs report generation requests.
- **RBAC module** — Defines `report.generate`, `report.export` permissions.

*No implemented modules currently import or call a report service.*

---

## Webhook

### Design Reference
`docs/03-modules/webhook/module-context.md`

### Planned Capabilities
- Register outbound webhook endpoints per org
- Event subscription (e.g., `drift.alert`, `evaluation.complete`, `billing.warning`)
- Async delivery with exponential backoff retry
- Delivery log (status code, response time, error details)
- Test event endpoint for validation
- Payload signature header for recipient verification

### Planned Routes
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/webhooks` | List webhook endpoints |
| POST | `/api/orgs/:orgId/webhooks` | Register webhook |
| GET | `/api/orgs/:orgId/webhooks/:webhookId` | Get details and delivery history |
| PUT | `/api/orgs/:orgId/webhooks/:webhookId` | Update webhook |
| DELETE | `/api/orgs/:orgId/webhooks/:webhookId` | Delete webhook |
| POST | `/api/orgs/:orgId/webhooks/:webhookId/test` | Send test event |

### Blocked User Flows
- **UC-3.8:** Configure Integration Channels (Webhooks)
- **Platform Lead Flow 7.1:** Configure Integration Channels (Webhooks)

### Dependencies on Existing Modules
- **Drift module** — Design spec: Drift alerts routed to webhooks. (Drift not implemented.)
- **Evaluation module** — Design spec: Evaluation completion events routed to webhooks.
- **Billing module** — Design spec: Billing events routed to webhooks.
- **Notification module** — Design spec: Notification uses Webhook for delivery. (Notification not implemented.)

*Note: `apps/control-plane/src/pages/api/webhooks/stripe.ts` is for Stripe payment webhooks, not the Webhook module. No implemented modules import or call a webhook service.*

---


## Implementation Readiness

| Module | DB Schema | RBAC | Audit | Billing |
| --- | --- | --- | --- | --- |
| Compliance | `compliancePolicies` exists | `compliance.configure`, `compliance.view` | `compliance.policy_*` actions | — |
| Notification | — | — | — | — |
| Report | — | `report.generate`, `report.export` | — | — |
| Webhook | — | TBD (`webhook.manage`) | — | — |
