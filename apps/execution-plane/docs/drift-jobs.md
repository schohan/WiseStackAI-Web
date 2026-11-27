# Drift monitoring jobs

Drift monitoring is supposed to keep proving a customer's choice. On a schedule, the backend re-runs that customer's evaluation on the model they use now (the champion) and on other models that still fit the same requirements. A cheaper model is a savings finding only when those scores say functionality held.

The control plane now runs that loop. Registry diffs still run on every scan. The eval re-run runs only when the org sets `publishFunctionalAlerts`. Eval scores still come from `MockInferenceClient` until the runtime calls a real provider, so leave publishing off for customer-facing savings claims.

## What runs today

The control plane owns drift. The execution plane has no drift route, no schedule, and no customer config.

| Piece | Where | What it actually does |
|-------|--------|------------------------|
| Org schedule | `DriftConfigDocument` in `apps/control-plane/src/lib/modules/drift/drift.schema.ts` | `enabled`, `schedule` (`daily` or `weekly`), `economicSavingsThresholdPercent`, `notifyInApp` |
| Per-evaluation watch | `EvaluationDriftWatchConfig` on the evaluation | `enabled` plus alert types: `economic`, `pricing`, `capability`, `deprecation`, `terms`, `new_model` |
| Due scan | `runDueDriftScans` in `drift-scheduler.ts` | Leases one org config, calls `scanWatchedChampions`, stamps `lastScheduledScanAt` |
| Scan body | `scanWatchedChampions` in `drift-scanner.ts` | Reads the champion from the model registry. Compares pricing, deprecation, capabilities, and compliance to the last snapshot. For `economic`, picks the cheapest eligible model and projects monthly cost from the workload profile |
| Manual re-check | `DriftService.triggerReEvaluation` | Creates a run with the champion and one alternative and calls `runEvaluation` when a canonical dataset exists. Without one, it returns a prefill and does not submit |

`economic` alerts are list-price math (`projectCost` on registry token prices). They do not include a score from the customer's dataset. A model can look cheaper and still fail the tasks the customer cares about.

Enabling a watch (`EvaluationService.setDriftWatch`) requires a saved champion, a paid plan, and credits. It does not store which dataset to re-run, which challengers to include, or how much score drop is acceptable.

## The job the product needs

For each watched evaluation that is due:

1. Load the customer's canonical dataset and the metrics from that evaluation.
2. Resolve the champion model.
3. Resolve other similar models: active, allowed by the org compliance policy, and eligible for the preset requirements already checked in `eligibilityEvidence` (context window, HIPAA/GDPR/SOC2, residency, excluded providers).
4. Submit one evaluation job that scores the champion and those similar models on the same samples.
5. Wait until the execution plane reports `completed`.
6. Keep a challenger only when its scores stay within the functionality floor of the champion.
7. Among challengers that held functionality, alert when projected savings meet `economicSavingsThresholdPercent`.

Similarity here means "meets the same preset and policy," which is what `drift-scanner.ts` already computes. It does not mean embedding distance.

## Where configuration lives

Configuration stays in the control plane. The execution plane cannot own it: it has no MongoDB, no user, and no memory after a restart. A drift run is a normal eval job. The new logic is the config that decides when to submit one, and the gate that reads the results.

### Already stored

Use these fields. Do not invent a second schedule.

| Field | Source | Use in the job |
|-------|--------|----------------|
| `driftConfigs.schedule` | org config | `daily` = 24h since `lastScheduledScanAt`, `weekly` = 7d. The lease in `runDueDriftScans` stays the lock |
| `driftConfigs.economicSavingsThresholdPercent` | org config | Minimum savings before an alert. Already applied to price-only alerts |
| `driftConfigs.notifyInApp` | org config | Whether the alert creates an in-app notification |
| `evaluation.driftWatch.types` | watch | Run the functional job when `economic` or `new_model` is on. Registry-only types (`pricing`, `capability`, `deprecation`, `terms`) stay in `scanWatchedChampions` and do not need an eval |
| `evaluation.championSelection.modelId` | watch | Always the first model in `model_ids` |
| `evaluation.canonicalDataset` | watch | Samples for `dataset.samples`. `triggerReEvaluation` already refuses to execute without this and returns a prefill instead |
| `evaluation.config.metrics`, `runsPerSample` | watch | Copied onto the eval submit. Default metrics in the runtime are `tool_accuracy`, `completion_rate`, `task_success_rate` when the payload omits them |
| Preset `requirements` | preset on the watch | Same eligibility checks as `eligibilityEvidence` |

### Functional fields

These are stored. Defaults apply when the field is absent.

| Field | Suggested home | Default | Meaning |
|-------|----------------|---------|---------|
| `functionalRecheck` | `evaluation.driftWatch` | on when `economic` or `new_model` is in `types` | `false` keeps price-only economic alerts even if the org publishes functional alerts |
| `publishFunctionalAlerts` | org `driftConfigs` | off | Submit the re-run and write score-gated savings alerts. Leave off while inference is mock |
| `maxChallengers` | `evaluation.driftWatch` | `3` | Cap similar models on one job, after the champion. Bounds credits and runtime |
| `scoreTolerance` | org `driftConfigs` | `0.02` | Absolute drop allowed on each 0–1 metric versus the champion. `0.02` means two percentage points |
| `maxCreditsPerRun` | org `driftConfigs` | unset | Refuse the submit when `models × samples × runsPerSample` exceeds this. The scan must not drain the org |

Do not put a cron expression on the execution plane. The existing daily/weekly lease is the clock.

## Similar-model selection

Run this in the control plane, in or next to `drift-scanner.ts`, before any HTTP call.

1. Start from active registry models other than the champion. The scan already loads up to 500.
2. Drop models rejected by `ComplianceService.filterModels`.
3. Drop models whose `eligibilityEvidence` is not all `eligible`.
4. Price them with `projectCost` on the effective workload profile (`WorkloadProfileRepository.findEffective`). Skip models with no usable price.
5. Keep models strictly cheaper than the champion on that projection. A model that is not cheaper cannot produce a savings finding.
6. Sort by projected monthly cost, ascending. Take `maxChallengers`.
7. The job model list is `[champion, ...those challengers]`. If the list has only the champion, skip the eval. Record nothing. A registry `new_model` alert can still fire from the existing scan.

`new_model` today alerts because a model was created after the last snapshot and is eligible. The functional job should include that model when it is also in the cheaper set, so the alert can later say whether quality held. Do not submit a job that is only the new model: without the champion on the same samples, there is no functionality comparison.

## Execution sequence

`runDueDriftScans` stays the entry point. After the registry scan for that org (or instead of the price-only `economic` branch when `functionalRecheck` is on), do this per watch.

```
runDueDriftScans
  lease DriftConfig
  scanWatchedChampions          (registry alerts: pricing, deprecation, capability, terms, new_model)
  for each watch with functionalRecheck
    select champion + similar models
    if fewer than 2 models: skip
    create a run document (new id; do not reuse the watched evaluation id)
    EvaluationService.runEvaluation
      POST /evals/run
        run_id = new run id
        dataset.samples = canonical dataset rows
        model_ids = champion then challengers
        models = display name, provider, pricing (so result cost labels match the registry)
        eval_config.metrics = watch metrics
        runs_per_sample = watch config
        no mock_scenario unless the web env forces one
    poll GET /evals/{run_id}/status until terminal
    on completed: GET /evals/{run_id}/results
    apply functionality gate and savings gate
    write drift alert or a "no savings" note on the run
  release lease
```

`triggerReEvaluation` must follow the same submit path. Today it stops at `createEvaluation`. Call `runEvaluation` on that new document when `canonicalDataset` is present. Keep the prefill return when the dataset is missing: there is nothing to execute.

### Execution-plane contract

No new route. One comparison is one eval job. See [API reference](./api-reference.md).

- `run_id` is the new run's id. Reusing the watched evaluation id returns `409 job_already_active` if a previous drift run is still `queued` or `running`, and it overwrites a finished job if you submit again. Drift history needs its own id. Store that id on the alert as `reEvaluationId` (the field already exists).
- `model_ids` order does not affect scoring. The control plane must remember which id is the champion. Put it in `eval_config.metadata` as `drift_champion_model_id` if the run document is not enough. The runtime ignores unknown metadata today (`EvalConfig.extra` is allow) and does not need a code change to accept it.
- Results to read: `summary.model_results[].scores` and `rank`, plus each row's `metadata.cost`, `token_count`, and `latency_ms`.
- `GET .../results` before `completed` is `409`. Treat `failed` and `cancelled` as a skipped finding, not as "champion is fine."
- A process restart drops the job. Evaluation sync does not refund a Python `404` today. A drift runner that only polls inside the cron lease will mark the watch failed when status is `404` and must not leave the lease held. The lease TTL is 15 minutes (`drift-scheduler.ts`). A realistic mock scenario sleeps 2–10 minutes and can outlive that lease. Functional drift submits must not send `mock_scenario`. They need `mode: "runtime"`.

### Functionality gate

Compare each challenger to the champion on the same result summary. Metrics are the ones requested on the job.

A challenger holds functionality when, for every metric in the summary:

```
challenger_score + 1e-9 >= champion_score - scoreTolerance
```

`scoreTolerance` defaults to `0.02`. Scores are 0–1 in the current engine. If the champion has no row for a metric, fail the gate for that challenger. Do not fill the gap with zero.

`rank` is not the gate. Rank uses a composite that inverts `hallucinationRate` and can prefer a model that dropped a metric the customer configured. The gate is per configured metric.

### Savings gate

Only challengers that held functionality are eligible.

Primary number: workload projection already used by the scanner (`savingsFor` / `projectCost`), champion versus challenger. Alert when `percent >= economicSavingsThresholdPercent`.

Secondary number, from the run, for the evidence payload: sum of `metadata.cost` on that model's result rows. This is the cost of this dataset, not a monthly forecast. Store both. The alert message should say the projection is from the workload profile and that the run cost is from this dataset.

If the workload profile is missing, do not invent a monthly dollar figure. You may still record the run-cost delta. Do not raise an `economic` alert from run cost alone until a profile exists, because the threshold is defined as a percent of projected spend.

### Alert contents that are missing

`DriftAlertDocument` can store `alternativeModelId`, `projectedSavings`, `priceSnapshots`, and `eligibilityEvidence`. A functional finding also needs:

- `reEvaluationId` (already on the document)
- per-metric champion score and challenger score
- `scoreTolerance` used
- summed run `metadata.cost` for both models

Without the scores, an operator cannot tell a price alert from a job that actually re-ran the eval.

Price-only `economic` alerts and functional alerts must not share a dedupe key. The scanner key is `economic:{evaluationId}:{alternativeModelId}:{percent}`. A functional alert should include the run id, or the price-only upsert will swallow the score evidence.

When `functionalRecheck` is on, stop emitting the price-only `economic` alert for that watch. Otherwise the customer sees a savings claim the eval has not checked.

## What this does not prove yet

`EvaluationRuntime` calls `MockInferenceClient`. Scores and `metadata.cost` are deterministic fakes derived from the expected output and the model price card. A drift job submitted today will complete and can exercise selection, polling, and the gate, but it cannot tell a customer that a cheaper model kept their functionality.

Real savings require a provider-backed inference client in the runtime, using `models[].pricing` and the champion's provider. Until that exists, keep functional alerts behind an explicit flag, or label them as pipeline checks. Do not send them as customer savings.

Registry alerts (`pricing`, `deprecation`, `capability`, `terms`) stay valid without inference. They describe the catalog, not the customer's task success.

## What is implemented

| Piece | Behavior |
|-------|----------|
| `publishFunctionalAlerts` on `driftConfigs` | Off unless set. `PUT /api/orgs/:orgId/drift/config` accepts it, plus `scoreTolerance` (0–1) and `maxCreditsPerRun` |
| Watch fields | `PUT` drift-watch accepts `functionalRecheck` and `maxChallengers` (1–10) |
| Price-only `economic` alerts | Still emitted when publishing is off, or when `functionalRecheck` is false |
| Similar models | `selectSimilarChallengers` in `drift-functional.ts` |
| Submit and poll | `runFunctionalDriftChecks`, called from `runDueDriftScans`. One `POST /evals/run` via `EvaluationService.runEvaluation`. New run id, `runTrigger: "drift"` |
| Gate | `challengerHoldsFunctionality`. Alert dedupe key `economic-functional:{evaluationId}:{challengerId}:{percent}` |
| Manual re-check | `triggerReEvaluation` calls `runEvaluation` after create |
| Execution plane route | None added |

`functionalRunId` on the watch snapshot points at an in-flight run so the next due scan syncs it instead of submitting a second job. A `404` from the execution plane clears that id. Failed and cancelled runs clear it too.

## Implementation map

| Change | File |
|--------|------|
| Watch and org fields (`functionalRecheck`, `maxChallengers`, `scoreTolerance`, `maxCreditsPerRun`) | `drift.schema.ts`, `evaluation-governance.schema.ts`, drift config API |
| Select champion + cheaper eligible models | new helper next to `drift-scanner.ts`. Reuse `eligibilityEvidence` and `ComplianceService.filterModels` |
| Submit and poll | `drift-scheduler.ts` after the registry scan. `EvaluationService.runEvaluation`, not only `createEvaluation` |
| Gate and alert | new function called with `summary.model_results` and row `metadata.cost`. Do not put this in the FastAPI app |
| Manual path | `DriftService.triggerReEvaluation` calls `runEvaluation` when the dataset exists |
| Execution plane | no new route. Optional later: real inference inside `EvaluationRuntime` so the scores mean something |

Related: [User flows](./user-flows.md), [Architecture](./architecture.md), [API reference](./api-reference.md).
