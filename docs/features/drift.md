# Feature: Drift

## Purpose

Watches two things and raises alerts:

- **A comparison's model choice.** Asks the chosen model the same prompt again and alerts when the answer changes, or
  when a new matching model arrives.
- **A project's approved model.** Alerts on catalog changes (price, status, capabilities, compliance terms, newly
  released or cheaper models), and can re-run the watched benchmark's canonical dataset to check whether a cheaper
  model keeps the scores.

Both are listed on the project's Watches tab.

Non-goals:

- The catalog write path is [model ingestion](model-ingestion.md) and [model registry](model-registry.md).
  Nothing here reads production traffic.
- Benchmark runs are [benchmarks](benchmarks.md). Drift only creates and submits them.

Drift is behind the release flag `enableDriftMonitoring`, which is off by default (the only flag that is).
Turn it on per org in system config.

## Workflows

### Turn on a watch

Trigger: `PUT benchmarks/[benchmarkId]/drift-watch` (`benchmark.run`) or `PUT projects/[projectId]/drift-watch`
(`project.update` and `drift.configure`). Both call `BenchmarkService.setDriftWatch`.

- The benchmark must have a current (not superseded) `approvedModel`.
- The flag must be on and the credit balance must be at least `DRIFT_MONITOR_MIN_CREDITS`
  (`canConfigureWatch` in `drift-access.ts`).
- The watch stores `types` (`economic`, `pricing`, `capability`, `deprecation`, `terms`, `new_model`),
  optional `functionalRecheck`, and `maxChallengers` (default 3, max 10).

- `economic` alerts need a workload profile. The panel asks for one when it is missing (see [FinOps](finops.md)).

### Watch a comparison's choice

Trigger: `PUT quick-compare/[matchId]/watch` (`quickCompare.run`). Code:
`lib/features/drift/workflows/prompt-check/`.

- Each maintenance pass queues one `drift_prompt_check` job per due watch (`runDuePromptChecks`). A watch has its own
  frequency or follows the org's schedule, and never runs faster than the run limits allow
  (`lib/modules/run-limits/run-limits.ts`). It asks the model again and compares the answer with the
  baseline by embedding similarity; below the threshold (default 0.85) it raises an `output_changed` alert. A check
  costs 1 credit, refunded if it fails.
- New matching models are looked for in the org's daily or weekly scan, for free.
- Steps, routes and failure modes: `docs/runbooks/13-drift-watch.md`.

### Registry scan

Trigger: the end of a registry refresh job (`scanWatchedApprovedModels(db, { trigger: "registry_refresh" })` in
`lib/features/model-ingestion/workflows/job-management/registry-refresh.worker.ts`), and `runDueDriftScans` in the
maintenance pass for each org whose `daily` or `weekly` interval is due.

Steps:

1. Find benchmarks with `driftWatch.enabled`, a current approval, and not archived. Skip orgs with the flag off or
   `driftConfigs.enabled` false.
2. Compare the approved model's catalog row with the last `driftWatchSnapshots` entry: price → `pricing`,
   status deprecated → `deprecation`, capabilities → `capability`, compliance → `terms`.
3. Look for eligible newer or cheaper models → `new_model`, and, with a workload profile and functional publishing
   off, a list-price `economic` alert above `economicSavingsThresholdPercent`.
4. Upsert alerts by dedupe key into `driftAlerts`, notify, audit, and save the new snapshot.

Invariants:

- Registry scans charge nothing. `chargeDriftMonitorCredits` (`lib/features/billing/workflows/accounts/drift-credits.ts`)
  has no callers.
- Alert evidence (price snapshots, workload profile, eligibility, savings) is fixed at detection time.
- The scheduler takes a 15-minute lease per org config, so runs do not overlap. Suspended orgs are skipped but
  marked as scanned.

### Functional re-check

Trigger: the scheduled scan, when the org config has `publishFunctionalAlerts: true` (default off).

1. For each watch with a canonical dataset, pick the approved model plus up to `maxChallengers` similar models
   that pass project compliance and are projected cheaper (`drift-functional.ts`).
2. Estimate credits; skip the watch if above `maxCreditsPerRun`, or if its last re-check was sooner than the benchmark
   run limit allows.
3. Create and submit an ordinary benchmark run (`runTrigger: "drift"`). It is charged as a `benchmark_run` job,
   with the drift re-evaluation discount from `credit-costs.ts`.
4. When the run completes, write an `economic` alert (dedupe key `economic-functional:`) only if every metric stays
   within `scoreTolerance` (default 0.02) of the approved model. The alert stores `functionalComparison` and
   `reBenchmarkId`. While publishing is on, price-only `economic` alerts are suppressed for that watch.

### Act on an alert

- `PUT drift/alerts/[alertId]` (`drift.configure`): acknowledge, dismiss with reason, or `add_challenger`.
  Statuses: `new` → `acknowledged` | `dismissed` | `re_evaluating` | `resolved`.
- `POST drift/alerts/[alertId]/re-evaluate` (`benchmark.run` and `drift.configure`): with a canonical dataset,
  creates a run with the current and alternative model, submits it, and sets the alert to `re_evaluating` with
  `reBenchmarkId`. Without one, returns a prefill payload and submits nothing.
- Lifecycle actions are audited and published as `drift.alert.*` events.

Notifications: `drift.alert.created` goes to the project owner and the user who turned the watch on, in-app when
`notifyInApp` is set. Drift events also go to the org's outbound webhooks. Drift alerts are not emailed
(`EMAIL_EVENT_TYPES` in `lib/modules/notification/notification-preferences.ts` does not include them). There is
no Slack channel.

## Access

| Check | Routes | Enforced by |
| --- | --- | --- |
| `enableDriftMonitoring` flag | all drift routes; scans | `getDriftAccess` in `lib/features/drift/workflows/watch/drift-access.ts`; routes return 403 `FEATURE_DISABLED` |
| `project.read` | `GET drift/access` | `pages/api/orgs/[orgId]/drift/access.ts` |
| `drift.view` | `GET drift/alerts`, `GET drift/alerts/[alertId]` | `requirePermission` |
| `quickCompare.run` | `PUT quick-compare/[matchId]/watch`, check now, accept | `withPromptWatchAuth` |
| `drift.configure` | `PUT drift/alerts/[alertId]`, re-evaluate, project drift watch | `requirePermission` |
| `benchmark.run` | re-evaluate, benchmark drift watch | `requirePermission` |
| `org.manage` | `GET/PUT drift/config` | `pages/api/orgs/[orgId]/drift/config.ts` |

`GET drift/access` returns flag state, credit balance and whether the caller can view or manage billing.

## Data

| Collection | Access | Holds |
| --- | --- | --- |
| `driftAlerts` | write | Alert type, severity, status, evidence, `reBenchmarkId`, `functionalComparison` |
| `driftPromptWatches` | write | Watches on a comparison's choice: baseline, threshold, last check, found models |
| `driftConfigs` | write | Org config: `enabled`, `schedule`, `economicSavingsThresholdPercent` (default 15), `scoreTolerance`, `maxCreditsPerRun`, `publishFunctionalAlerts`, `notifyInApp`, scheduler lease |
| `driftWatchSnapshots` | write | Last compared catalog snapshot per watched benchmark |
| `benchmarks` | read/write `driftWatch` | Watches, approvals, re-benchmark runs |
| `projects`, workload profiles, model registry | read | Compliance, savings projection, catalog rows |

## Config and flags

- Release flag `enableDriftMonitoring` (system config, off by default).
- Org settings on `driftConfigs` (above); no drift-specific env var.
- Drift add-on price is billing config (`STRIPE_PRICE_DRIFT_ADDON_MONTHLY`); see [Billing](billing.md).
- Functional re-checks call real providers unless `INFERENCE_MODE=mock`.

## Operations

- Trigger: registry refresh, the maintenance pass (`lib/modules/maintenance/maintenance.ts`), or a member's
  re-evaluate.
- Cancel: scans cannot be cancelled. A re-benchmark run is cancelled like any benchmark run.
- Failures: a scan error after a registry refresh is logged and does not fail the refresh job. A functional run
  that does not finish within the wait is picked up on the next check.
- Runbook: [drift watch](../runbooks/13-drift-watch.md).

## Code map

| Path | Role |
| --- | --- |
| `lib/features/drift/workflows/watch/drift-scanner.ts` | Registry diff, alerts, notifications |
| `lib/features/drift/workflows/watch/drift-scheduler.ts` | Due-org lease, scan, functional checks |
| `lib/features/drift/workflows/watch/drift-functional.ts` | Challenger selection and score gate |
| `lib/features/drift/workflows/watch/drift-functional-runner.ts` | Submits and reads functional runs |
| `lib/features/drift/workflows/watch/drift.service.ts` | Alert lifecycle, add challenger, re-evaluate |
| `lib/features/drift/workflows/watch/drift.repository.ts` | Alerts and config |
| `lib/features/drift/workflows/watch/drift-access.ts` | Flag and credit gate |
| `pages/api/orgs/[orgId]/drift/` | Config, alerts, access routes |

## Not built

- Escalation paths per drift type, Slack delivery, and email for drift alerts.
- Monitoring of production traffic (the interaction-based drift monitor prices in `credit-costs.ts` are unused).
