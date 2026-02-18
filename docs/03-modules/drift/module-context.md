# Module: Drift

## Responsibility

Monitors the AI model registry for changes that affect active presets and model selections — including economic drift, pricing drift, capability drift, deprecation drift, and terms drift — and manages alert lifecycle.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/drift/config` | Get drift monitoring configuration |
| PUT | `/api/orgs/:orgId/drift/config` | Update drift monitoring configuration |
| GET | `/api/orgs/:orgId/drift/alerts` | List drift alerts (filterable by type/status) |
| GET | `/api/orgs/:orgId/drift/alerts/:alertId` | Get drift alert details with comparison data |
| PUT | `/api/orgs/:orgId/drift/alerts/:alertId` | Update alert status (acknowledge, dismiss, escalate) |
| POST | `/api/orgs/:orgId/drift/alerts/:alertId/re-evaluate` | Trigger re-evaluation from a drift alert |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `driftAlerts` | Read/Write | Drift detection events and their lifecycle |
| `presets` | Read | Active presets compared against registry changes |
| `models` | Read | Current vs. previous model state |
| `providers` | Read | Current vs. previous provider state |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Background Worker (Drift Scanner) | Scheduled job that compares registry state against active presets |
| Model Registry module | Source of model/provider data changes |
| Preset module | Active presets are the baseline for drift comparison |
| Evaluation module | Re-evaluation can be triggered from drift alerts |
| Notification module | Delivers drift alerts to configured channels |
| Audit module | Logs drift alert creation and resolution |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `drift.configure` | Set up drift monitoring rules and thresholds |
| `drift.view` | View drift alerts and history |

## Invariants

- Drift monitoring is scoped to `organizationId`.
- Drift types: `economic` (cheaper alternative), `pricing` (price change), `capability` (benchmark change), `deprecation` (model deprecated), `terms` (ToS/compliance change).
- Thresholds are configurable per drift type (e.g., alert if a 20%+ cheaper alternative appears).
- Alert statuses: `new` -> `acknowledged` | `dismissed` | `re_evaluating` | `resolved`.
- Each alert includes: current model vs. alternative, comparison across all dimensions, projected savings, and compliance status.
- Drift monitoring is a Tier 2 (Platform) feature — gated by `enableDriftMonitoring` feature flag.
- Notification channels are configurable: in-app, email, Slack, webhook.
- Escalation paths can be assigned per drift type (e.g., economic drift -> Finance User).

## Document Structure

```
{
  _id, organizationId,
  type: "economic" | "pricing" | "capability" | "deprecation" | "terms",
  presetId, currentModelId, alternativeModelId,
  comparison: {
    costDelta, performanceDelta, complianceDelta
  },
  severity: "info" | "warning" | "critical",
  status: "new" | "acknowledged" | "dismissed" | "re_evaluating" | "resolved",
  resolvedBy, resolvedAt, resolution,
  detectedAt, createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `src/lib/modules/drift/drift.schema.ts` | Interfaces for DriftAlert, DriftConfig documents |
| `src/lib/modules/drift/drift.repository.ts` | Data access for driftAlerts collection |
| `src/lib/modules/drift/drift.service.ts` | Alert CRUD, configuration management, alert lifecycle |
| `src/lib/modules/drift/drift-scanner.ts` | Drift detection logic (used by background worker) |
| `src/pages/api/orgs/[orgId]/drift/config.ts` | GET/PUT drift configuration |
| `src/pages/api/orgs/[orgId]/drift/alerts/index.ts` | GET list alerts |
| `src/pages/api/orgs/[orgId]/drift/alerts/[alertId].ts` | GET detail, PUT update status |
| `src/pages/api/orgs/[orgId]/drift/alerts/[alertId]/re-evaluate.ts` | POST trigger re-evaluation |

## Application Use Cases

- **UC-2.4:** Configure Drift Monitoring and Alerts
- **UC-2.5:** Receive and Act on Drift Alert
