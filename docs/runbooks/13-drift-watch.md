# Runbook: Drift watch

## What and when

Drift watch re-checks models on a schedule and raises an alert when something changes. It watches two things:

- **A comparison's model choice.** It re-asks the chosen model the comparison's prompt (with its files) and alerts when the answer's similarity to the baseline answer drops below the watch's threshold (0.85 by default). Members turn it on in the **Watch** tab of the comparison's results page (`src/components/drift/ChoiceWatchPanel.svelte`).
- **An approved model.** It alerts on a registry price, deprecation, capability or compliance change, a better new model, or a drop in quality on a functional re-check.

Both are listed on the project's **Watches** tab (`/app/projects/<id>/watches`, `src/components/find/ProjectWatchesPage.svelte`). One line gives the schedule, the last scan and about what the answer checks cost a month, with **Change schedule** for people with `org.manage` (it changes the whole organization); a warning shows when a scan is more than 12 hours late (`src/lib/drift-schedule.ts`). Then rows (`src/components/drift/WatchRow.svelte`, rules in `src/lib/find/watch-rows.ts`): what **needs a look** (a changed answer, found models, a failed or skipped check, or a new alert on an approved model), the other model choices, watched or not, and the other approved models. A choice has **Answer** (paid) and **New models** (free) switches, an approved model has **Model changes**. Rows keep their place until the page is loaded again. Every alert link (`?driftAlert=<id>`, `FIND_ROUTES.driftAlert`) opens here, at the row the alert is about. An approval is copied to a run and its benchmark, and the watch is stored on whichever page turned it on; `findApprovalWatches` (`src/lib/features/benchmarks/workflows/runs/approval-supersede.ts`) treats the two as one watch, so every page shows the same state and turning it off clears both. Drift is behind the release flag `enableDriftMonitoring`, which is off for every org until a superadmin turns it on (Admin → Feature flags).

## Code path

1. Turn on: **Watch this model** in the benchmark's "Watch for changes" panel (`src/components/find/DriftWatchPanel.svelte`, same layout and wording as the model choice panel) → `src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/drift-watch.ts`. Alert types are under "Alert settings", with "Turn off model watch". The schedule and the savings threshold (`src/components/drift/DriftOrgSettings.svelte`) are there too, and under **Change schedule** on the Watches page. Org settings: `src/pages/api/orgs/[orgId]/drift/config.ts`; access check: `src/pages/api/orgs/[orgId]/drift/access.ts`.
2. Schedule: the maintenance command (see 10) calls `runDueDriftScans` in `src/lib/features/drift/workflows/watch/drift-scheduler.ts`. It scans orgs whose `schedule` is `daily` (last scan over 24 hours ago) or `weekly` (over 7 days ago).
3. Scan: `src/lib/features/drift/workflows/watch/drift-scanner.ts` compares the approved model's current registry entry (pricing, status, capabilities, compliance data) with the stored snapshot in `driftWatchSnapshots`, and looks for new models that meet the project's requirements. Functional re-checks run through `src/lib/features/drift/workflows/watch/drift-functional-runner.ts`, which queues a benchmark run (see 08) and reads it back with `reconcileWithJob`. Service logic: `src/lib/features/drift/workflows/watch/drift.service.ts`.
4. Charges: registry scans cost nothing. A functional re-check is an ordinary benchmark run and is charged like one (see 08). It is skipped when its estimate is above the drift config's `maxCreditsPerRun`, or when the last one for that model was sooner than the benchmark run limit allows (`functionalRunAt` in `driftWatchSnapshots`). Turning a watch on needs a minimum credit balance (`DRIFT_MONITOR_MIN_CREDITS` in `src/lib/features/drift/workflows/watch/drift-access.ts`).
5. Model choice watches: `src/lib/features/drift/workflows/prompt-check/`.
   - Routes: `src/pages/api/orgs/[orgId]/quick-compare/[matchId]/watch/index.ts` (GET, PUT `{enabled, similarityThreshold, frequency}`; `frequency` is one from `src/lib/run-frequency.ts`, or null to follow the org's schedule), `watch/check.ts` (check now), `watch/accept.ts` (the last answer becomes the baseline and the open alert is resolved), the Watches page list `src/pages/api/orgs/[orgId]/projects/[projectId]/prompt-watches.ts` (watches, choices with no watch, open alerts on approved models, the schedule), and per-project counts for the Projects page `src/pages/api/orgs/[orgId]/prompt-watches/summary.ts` (`?projectIds=`, up to 200; watching, answer changes, new models, counted as on the Watches tab). Reading needs `drift.view`; changing needs `quickCompare.run`. Settling an alert on an approved model needs `drift.configure`.
   - `prompt-watch.service.ts`: turning a watch on stores the chosen answer as the baseline and creates the org's drift config if it has none. A changed choice (another model or another answer) re-bases the watch.
   - `prompt-check-scheduler.ts`: maintenance calls `runDuePromptChecks` on every pass. A watch is due when its own `frequency` (or the org's `schedule` when it has none) has passed since `lastScheduledAt`, never sooner than the run limit allows (next point). A watch with a check in flight waits. The check is claimed in the same write that sets `lastScheduledAt`, so overlapping passes charge once.
   - Run limits: the fastest that scheduled work may repeat, for answer checks and for benchmarks. The platform's is set in Admin → Run limits (`systemConfig` key `runLimits`; daily and weekly until changed; every 15 minutes is the fastest it can be set to), an org's in Settings → Governance (`organizations.settings.governance.runLimits`). The strictest applies, worked out on every save and every pass in `src/lib/modules/run-limits/run-limits.ts`. Saved frequencies are never rewritten: one that is now too fast runs at the limit, and the panel says so. **Check now** isn't limited. The scheduler looks for due work every `MAINTENANCE_INTERVAL_SECONDS` (300), so a run can start up to one interval late; keep it well under 15 minutes.
   - `prompt-check-job.ts` (job `drift_prompt_check`): runs the chosen model once, embeds the baseline and the new answer with the **Similarity** platform model (Admin → Platform models, use case `driftSimilarity`; it picks an embedding model by itself when unset), and compares them by cosine similarity. A changed answer raises one `output_changed` alert per baseline, which later changed checks refresh.
   - Charges: each check costs what a one-model comparison costs (1 credit, reason `drift_monitor`), charged when it is queued and refunded once if it fails. The platform pays for the embedding call. A scheduled check above `maxCreditsPerRun` is skipped and recorded as skipped.
   - New models (`prompt-watch-new-models.ts`, rule in `new-model-match.ts`): free and alert only. Each due drift scan reports registry models added after the watch was turned on that are active, have one of the comparison category's capabilities, read images when the comparison had files, are allowed by the org's access lists, and cost no more per token than the chosen model. One `new_model` alert per watch per scan; each model is reported once. Found models stay on the watch (newest 20) until dismissed (`watch/dismiss-model.ts`). Turning the watch off resolves its open alert and hides them; they show again when it is turned back on. **Compare** opens `/compare/new?from=<comparison>&models=<chosen>,<new>` prefilled.
6. Alerts: `src/pages/api/orgs/[orgId]/drift/alerts/index.ts`; acknowledge or resolve one with `src/pages/api/orgs/[orgId]/drift/alerts/[alertId].ts`. Alerts also go out as in-app notifications (when the drift config's `notifyInApp` is on) and as `drift.alert.*` webhooks. They are not emailed.

## Data

| Collection | Notes |
| --- | --- |
| `driftConfigs` | `schedule`, `lastScheduledScanAt`, thresholds |
| `driftWatchSnapshots` | Baseline results to compare against |
| `driftAlerts` | `status`, severity, what changed. `source` is `benchmark` or `comparison`; a comparison alert has `quickCompareId`, `promptWatchId` and `outputComparison` (both answers, similarity, threshold) |
| `driftPromptWatches` | One per comparison: the chosen model, prompt, files, `baseline` (text, cached embedding), `similarityThreshold`, `enabled`, `frequency`, `lastScheduledAt`, `lastCheck` |
| `jobQueue`, `benchmarks` | Functional re-checks (benchmark runs); model choice checks (`drift_prompt_check`) |

## Settings

A running scheduler, which runs maintenance (without it, no scans run; see 10). In development, `pnpm dev:full` starts one. A running worker for functional re-checks and model choice checks (see 08). For model choice checks, an embedding model in the registry, or one set as the **Similarity** platform model. The `enableDriftMonitoring` flag turned on for the org (Admin → Feature flags); with it off, scans skip the org and drift pages return 403.

## Test it

- Unit: `npx vitest run src/test/modules/drift src/lib/features/drift src/lib/word-diff.test.ts`.
- Manual, model choice (mock inference): choose a model on a comparison, turn on the **Answer changes** switch in the Watch tab, then **Check now**: expect "No change". To see a change, queue a check with `mockScenario: "changed-output"` (POST `watch/check`, mock mode only): expect "Answer changed", a word diff, an alert and an in-app notification; **Accept as new baseline** resolves it.
- Manual: turn on drift watch for a completed benchmark, set `lastScheduledScanAt` back two days in `driftConfigs`, then call maintenance (see 10). Expect a new `lastScheduledScanAt`, and an alert if the model's registry entry changed (for example, edit its pricing first). A functional re-check also queues a benchmark run in `jobQueue`.

## Debug it

- `db.driftConfigs.find({organizationId: O})`: check `schedule` and `lastScheduledScanAt`.
- `db.driftAlerts.find({organizationId: O}).sort({createdAt:-1}).limit(5)`.
- `db.driftPromptWatches.find({organizationId: O}, {choiceName: 1, enabled: 1, lastCheck: 1})`: a watch's last check, its similarity and error.
- No scans at all: maintenance isn't running (see 10).

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| A router (Auto Router and others) is never reported as a cheaper or new matching model | It has no fixed price (stored negative), so it can't be said to cost less. If the chosen model is itself a router, new models are reported without a price claim | None needed |
| A watch never sends a cheaper-model alert | The project has no workload plan, so the saving can't be worked out | Answer the estimate question in the watch's details, or fill in Workload planning in the project's Settings |
| No scans ever run | The scheduler isn't running | See 10 |
| "The daily check is late" on the Watches page or a comparison | No scan has run for the org: maintenance isn't being called, or drift is off for it | See 10; check `driftConfigs.lastScheduledScanAt` |
| Answer checks run less often than the watch is set to | A run limit is stricter than the choice | Expected; the watch says whose limit it is. See Run limits above |
| Watches are on but one project is never checked | The project is archived: its scheduled checks pause and "Check now" is refused | Restore it in the project's Settings |
| Scan skipped for one org | Not due yet, org suspended, `enableDriftMonitoring` off, or drift config disabled | Wait, or check the flag and `driftConfigs.enabled` |
| Re-check never runs | Its estimate is above `maxCreditsPerRun`, or no challenger models qualify | Raise the cap in drift config |
| Re-check stays pending | No worker is running, or the benchmark job failed | Start a worker; check `jobQueue` (see 08) |
| Many false alerts | Thresholds too tight, or a noisy judge | Raise thresholds in drift config |
| Model choice check fails with "Set a Similarity model" | No embedding model in the registry and none set | Add one, or choose one in Admin → Platform models → Similarity. The check is refunded |
| Model choice check stays "Check queued" | No worker is running | Start a worker (see 08) |
| Watch tab missing on a comparison | No model choice yet, or the member lacks `drift.view` | Choose a model; check the role |
| 403 on drift pages | `enableDriftMonitoring` is off for the org, or the role lacks `drift.view` / `drift.configure` (`org.manage` for drift config) | Check the `drift/access.ts` result and the role |

## Undo

Turn drift watch off for the benchmark, or turn the model choice watch off (its baseline is kept for when it is turned back on). Resolve alerts that were wrong. Re-check benchmark runs follow the benchmark refund rules (see 08).
