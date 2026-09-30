# Module: Drift

## Implementation status

Phase 4 drift alerts are implemented. The scanner is registry-driven: it runs
after a successful registry refresh and through `runDueDriftScans` for configured
daily/weekly schedules. It does not use production telemetry and does not deduct
recurring drift credits.

## Responsibility

Monitors selected evaluations and final model selections on scenario presets for changes that affect the user's application scenario — including economic drift, pricing drift, capability drift, deprecation drift, terms drift, workload drift, and newly released models that match the scenario — and manages alert lifecycle.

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
| `stagedModels` | Read | Current vs. previous staged model state |
| `providers` | Read | Current vs. previous provider state |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Background Worker (Drift Scanner) | Scheduled job that compares registry state and newly released models against watched scenario selections |
| Model Registry module | Source of model/provider data changes |
| Preset module | Scenario presets, final model selections, canonical datasets, and selected evaluations are the baseline for watch comparison |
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
- Watches are configured for selected evaluations and/or final model selections on scenario presets. Unwatched presets do not consume scheduled evaluation budget.
- Drift types: `economic` (cheaper alternative), `pricing` (price change), `capability` (benchmark change), `deprecation` (model deprecated), `terms` (ToS/compliance change), **`workload` (validated model's scores on canonical golden dataset have declined — detected by scheduled re-evaluation)**.
- New-model watches compare newly released active models that match the same scenario preset against the current final model list.
- Thresholds are configurable per drift type (e.g., alert if a 20%+ cheaper alternative appears).
- Alert statuses: `new` -> `acknowledged` | `dismissed` | `re_evaluating` | `resolved`.
- Each alert includes: current model vs. alternative/new release, comparison across all dimensions, projected savings, scenario fit, and compliance status where governed by policy.
- Alert evidence is immutable at detection time: registry price snapshots,
  effective workload profile, projected monthly/annual savings, eligibility
  checks, confidence, and source data quality are stored on the alert.
- Lifecycle actions (acknowledge, dismiss with reason, add challenger, and
  re-evaluate) are audited and emitted as webhook events.
- Re-evaluation uses the watched evaluation's canonical dataset automatically.
  Without one, the API returns a prefill payload for the evaluation wizard.
- **`workload` drift alerts** include: current validated model scores vs. recent re-evaluation scores; decline threshold (e.g., alert if accuracy drops >5%); link to the triggering re-evaluation.
- Drift monitoring is a Tier 2 (Platform) feature — gated by `enableDriftMonitoring` feature flag.
- Notification channels are configurable: in-app, email, Slack, webhook.
- Escalation paths can be assigned per drift type (e.g., economic drift → Finance User; workload drift → AI/ML Engineer).
- **Evaluation-aware re-evaluate behavior:** When `POST .../re-evaluate` is called on a drift/new-model alert whose preset has `canonicalDataset` and `validatedSelection`, the system automatically creates an evaluation with `modelIds = [preset.validatedSelection.modelId, alert.alternativeModelId]` and `datasetId = preset.canonicalDataset.datasetId`. If the preset has no canonical dataset, the user is prompted to select a dataset manually before the evaluation can be created.

## Document Structure

```
{
  _id, organizationId,
  type: "economic" | "pricing" | "capability" | "deprecation" | "terms" | "workload" | "new_model",
  presetId, currentModelId, alternativeModelId,
  watchSource: "selected_evaluation" | "final_model",
  comparison: {
    costDelta, performanceDelta, complianceDelta
  },
  severity: "info" | "warning" | "critical",
  status: "new" | "acknowledged" | "dismissed" | "re_evaluating" | "resolved",
  resolvedBy, resolvedAt, resolution,

  // Populated when type === "workload": links to the re-evaluation run that
  // detected the score decline on the preset's canonical golden dataset.
  workloadDrift?: {
    canonicalDatasetId: string,
    triggeringEvaluationId: string,
    scoreDecline: {             // per-metric absolute decline values
      accuracy?: number,
      completeness?: number,
      hallucinationRate?: number
    },
    baselineEvaluationId: string  // the previously accepted evaluation for comparison
  },

  // Set when re-evaluate is triggered from this alert; links back to the
  // evaluation created by the evaluation-aware re-evaluate flow.
  reEvaluationId?: string,

  detectedAt, createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `src/lib/modules/drift/drift.schema.ts` | Interfaces for DriftAlert (including `workload` type and `workloadDrift` field), DriftConfig documents |
| `src/lib/modules/drift/drift.repository.ts` | Data access for driftAlerts collection; `setReEvaluationId` |
| `src/lib/modules/drift/drift.service.ts` | Alert CRUD, configuration management, alert lifecycle; evaluation-aware `triggerReEvaluation` |
| `src/lib/modules/drift/drift-scanner.ts` | Drift detection logic (used by background worker); includes scheduled workload drift check via preset canonical datasets |
| `src/pages/api/orgs/[orgId]/drift/config.ts` | GET/PUT drift configuration |
| `src/pages/api/orgs/[orgId]/drift/alerts/index.ts` | GET list alerts |
| `src/pages/api/orgs/[orgId]/drift/alerts/[alertId].ts` | GET detail, PUT update status |
| `src/pages/api/orgs/[orgId]/drift/alerts/[alertId]/re-evaluate.ts` | POST trigger re-evaluation (evaluation-aware: auto-creates evaluation from canonical dataset + champion vs. challenger when available) |

## Application Use Cases

- **UC-2.4:** Configure Drift/New-Model Watch and Alerts (including workload drift threshold and schedule configuration)
- **UC-2.5:** Receive and Act on Drift/New-Model Alert (evaluation-aware re-evaluate CTA when preset has canonical dataset)
