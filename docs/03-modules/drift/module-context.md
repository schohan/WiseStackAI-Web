# Module: Drift

## Implementation status

Two checks run from `runDueDriftScans`:

1. **Registry scan** (`scanWatchedApprovedModels`). Compares the approved model's catalog price, status, capabilities, and compliance with the last snapshot. `economic` alerts from this path are list-price projections. They are the default.
2. **Functional re-run** (`runFunctionalDriftChecks`). When org config `publishFunctionalAlerts` is true, the scheduler submits one eval job per watched benchmark: the canonical dataset, the approved model, and up to `maxChallengers` similar models (eligible under project compliance, policy-allowed, projected cheaper). A savings alert is written only when every configured metric stays within `scoreTolerance` of the approved model (default 0.02). That alert's dedupe key starts with `economic-functional:`. Price-only `economic` alerts are suppressed for that watch while publishing is on.

`publishFunctionalAlerts` defaults off. Eval inference in the execution plane is still `MockInferenceClient`, so scores are not a customer-grade functionality proof until that client calls a real provider. Manual `POST .../re-evaluate` creates the comparison benchmark and calls `runBenchmark`.

The scanner does not read production traffic. Functional runs deduct benchmark credits (with the drift re-eval discount). Registry-only scans do not.

## Responsibility

Monitors selected benchmarks for registry changes and, when functional publishing is on, re-runs the canonical dataset on the approved model and similar models so a cheaper model is reported only when scores hold.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/drift/config` | Get drift monitoring configuration |
| PUT | `/api/orgs/:orgId/drift/config` | Update drift monitoring configuration |
| GET | `/api/orgs/:orgId/drift/alerts` | List drift alerts (filterable by type/status) |
| GET | `/api/orgs/:orgId/drift/alerts/:alertId` | Get drift alert details with comparison data |
| PUT | `/api/orgs/:orgId/drift/alerts/:alertId` | Update alert status (acknowledge, dismiss, escalate) |
| POST | `/api/orgs/:orgId/drift/alerts/:alertId/re-evaluate` | Trigger re-benchmark from a drift alert |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `driftAlerts` | Read/Write | Drift detection events and their lifecycle |
| `projects` | Read | Project compliance requirements for watched approvals |
| `benchmarks` | Read | Watched benchmarks and their approved models |
| `stagedModels` | Read | Current vs. previous staged model state |
| `providers` | Read | Current vs. previous provider state |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Background Worker (Drift Scanner) | Scheduled job that compares registry state and newly released models against watched scenario selections |
| Model Registry module | Source of model/provider data changes |
| Project module | Each project's current approved model per scenario, canonical datasets, and watched benchmarks are the baseline for watch comparison |
| Benchmark module | Re-benchmark can be triggered from drift alerts |
| Notification module | Delivers drift alerts to configured channels |
| Audit module | Logs drift alert creation and resolution |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `drift.configure` | Set up drift monitoring rules and thresholds |
| `drift.view` | View drift alerts and history |

## Invariants

- Drift monitoring is scoped to `organizationId`.
- Watches are configured on a project's approved models (one current approval per project and scenario). A replaced approval can't be watched, and the scanner skips it. Unwatched approvals do not consume scheduled benchmark budget.
- Drift types stored on alerts: `economic`, `pricing`, `capability`, `deprecation`, `terms`, `new_model`. There is no separate `workload` alert type. Score comparison from a functional re-run is stored on the `economic` alert as `functionalComparison`.
- New-model watches still compare newly released eligible models in the registry scan. A functional re-run includes a new model only when it is also projected cheaper than the approved model.
- Org config: `schedule` (`daily` or `weekly`), `economicSavingsThresholdPercent` (default 15), `scoreTolerance` (default 0.02 when unset), `maxCreditsPerRun` (optional), `publishFunctionalAlerts` (default off), `notifyInApp`.
- Per-benchmark watch: `types`, `functionalRecheck` (omit to follow the type list; `false` keeps price-only economic alerts even when publishing is on), `maxChallengers` (default 3, max 10).
- Alert statuses: `new` -> `acknowledged` | `dismissed` | `re_evaluating` | `resolved`.
- Each alert includes: current model vs. alternative/new release, comparison across all dimensions, projected savings, scenario fit, and compliance status where governed by policy.
- Alert evidence is immutable at detection time: registry price snapshots,
  effective workload profile, projected monthly/annual savings, eligibility
  checks, confidence, and source data quality are stored on the alert.
- Lifecycle actions (acknowledge, dismiss with reason, add challenger, and
  re-evaluate) are audited and emitted as webhook events.
- Re-benchmark uses the watched benchmark's canonical dataset. `POST .../re-evaluate` submits that run to the execution plane when the dataset is present. Without one, the API returns a prefill payload and does not submit.
- A functional `economic` alert includes `reBenchmarkId`, per-metric approved model and challenger scores, `scoreTolerance`, and the summed run cost for both models. The monthly dollar figure still comes from the workload profile, not from the dataset run cost.
- Drift monitoring is a Tier 2 (Platform) feature — gated by `enableDriftMonitoring` feature flag.
- Notification channels are configurable: in-app, email, Slack, webhook.
- Escalation paths can be assigned per drift type (e.g., economic drift → Finance User; workload drift → AI/ML Engineer).
- **Re-evaluate:** `POST .../re-evaluate` loads the watched benchmark. With a canonical dataset and a valid approved model plus alternative, it creates a run (`runTrigger: "drift"`) whose `modelIds` are those two models and calls `runBenchmark`. Without a canonical dataset, the response is a prefill and no job is submitted.

## Document Structure

```
{
  _id, organizationId,
  type: "economic" | "pricing" | "capability" | "deprecation" | "terms" | "new_model",
  projectId, scenarioId, benchmarkId, teamId, currentModelId, alternativeModelId,
  watchSource: "selected_benchmark" | "final_model",
  comparison: {
    costDelta, performanceDelta, complianceDelta
  },
  severity: "info" | "warning" | "critical",
  status: "new" | "acknowledged" | "dismissed" | "re_evaluating" | "resolved",
  resolvedBy, resolvedAt, resolution,

  // Set when a functional re-run or POST .../re-evaluate created the comparison.
  reBenchmarkId?: string,
  functionalComparison?: {
    scoreTolerance: number,
    approvedModelId: string,
    challengerModelId: string,
    metrics: { name: string, approved model: number, challenger: number }[],
    championRunCost: number,
    challengerRunCost: number
  },

  detectedAt, createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift.schema.ts` | Drift alert, org config (`publishFunctionalAlerts`, `scoreTolerance`, `maxCreditsPerRun`), watch snapshot |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift.repository.ts` | Data access for driftAlerts collection; `setReBenchmarkId` |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift.service.ts` | Alert CRUD, configuration management, alert lifecycle; benchmark-aware `triggerReBenchmark` |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift-scanner.ts` | Registry diff and price-only economic alerts |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift-functional.ts` | Similar-model selection and the per-metric functionality gate |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift-functional-runner.ts` | Submits and polls the eval, then writes a functional economic alert |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift-scheduler.ts` | Daily/weekly lease, then registry scan, then functional checks |
| `apps/control-plane/src/pages/api/orgs/[orgId]/drift/config.ts` | GET/PUT drift configuration |
| `apps/control-plane/src/pages/api/orgs/[orgId]/drift/alerts/index.ts` | GET list alerts |
| `apps/control-plane/src/pages/api/orgs/[orgId]/drift/alerts/[alertId].ts` | GET detail, PUT update status |
| `apps/control-plane/src/pages/api/orgs/[orgId]/drift/alerts/[alertId]/re-evaluate.ts` | POST trigger re-benchmark (benchmark-aware: auto-creates benchmark from canonical dataset + approved model vs. challenger when available) |

## Application Use Cases

- **UC-2.4:** Configure Drift/New-Model Watch and Alerts (including workload drift threshold and schedule configuration)
- **UC-2.5:** Receive and Act on Drift/New-Model Alert (benchmark-aware re-evaluate CTA when the watched benchmark has a canonical dataset)
