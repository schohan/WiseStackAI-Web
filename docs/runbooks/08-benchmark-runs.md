# Runbook: Benchmark runs (and stuck jobs)

## What and when

A member scores shortlisted models on a dataset. The UI calls this a **dataset test**; code, collections, permissions and the API keep the `benchmark` names. The run costs credits up front and is refunded if it fails or is cancelled. Results lead to a recommendation, an approval and drift watch. Needs benchmark permissions; reviewing someone else's pick needs `benchmark.approve`.

## Code path

1. Setup, in one form (`src/lib/features/benchmarks/ui/DatasetTestForm.svelte`): scenario, dataset, models, scoring, run. A comparison shows it in its **Dataset test** tab (see 06); **Start with a dataset** on the Model Comparison tab opens it alone, at `src/pages/app/projects/[projectId]/compare/dataset.astro` → `DatasetTestStartPage.svelte`.
   - It starts from the query when there is one: `benchmarkId` (a saved setup), `collectionId`, `modelIds`, `scenarioId`, `datasetId` with `datasetVersion`. Otherwise the models are those chosen in the project's comparisons, else the latest finalists (`modelsToStartWith` in `dataset-test-start.ts`), else three suggested ones.
   - **Save for later** saves a draft benchmark, listed as **Setup started**. Nothing is saved before that. **Run** saves and starts it.
   - What is wrong with the chosen dataset shows under it (`BenchmarkDatasetChecks.svelte`): models that can't read its images, another kind of task, personal data, not reviewed, few cases. Changing the dataset picks its scores again (`dataset-scores.ts`). A scenario with `runsSupported: false` (the audio ones) can't be run and says so.
   - The model catalog opens filtered to the scenario's task (`discovery` in `benchmark-scenario.catalog.ts`). When no model on offer is tagged for that task, `resolveScenarioDiscovery` (`src/lib/find/scenario-discovery.ts`, shared with Quick Compare) opens the closest general task instead, or every model if that is empty too.
2. Estimate: `src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/estimate.ts`.
3. Run: `src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/run.ts` → `BenchmarkService.runBenchmark` in `src/lib/features/benchmarks/workflows/runs/benchmark.service.ts`:
   - checks state, personal data, prompt slots, the judge and case files, then deducts credits; costs are in `src/lib/features/billing/workflows/accounts/credit-costs.ts`
   - queues a `benchmark_run` job (`src/lib/features/benchmarks/workflows/runs/benchmark-job.schema.ts`). The job holds only ids and the mock flag; no provider key is stored with it. A second run of the same benchmark while one is queued gets 409.
4. A worker runs the job: `src/lib/features/benchmarks/workflows/runs/benchmark-job.ts`.
   - `src/lib/features/benchmarks/workflows/runs/benchmark-run-input.ts` rebuilds the run from the database (cases, models, prices, judge, prompt).
   - `src/lib/features/benchmarks/workflows/runtime/benchmark-runtime.ts` runs every case × model × run, with tools, retrieval and judge metrics. Credentials are resolved per call in `src/lib/features/benchmarks/workflows/runtime/model-client.ts`.
   - Each finished unit is saved in `benchmarkUnitCheckpoints`, so a job retried after a lost worker skips finished units.
   - Results go through `recordRunResults` → `persistRunResults`; a failure goes through `recordRunFailure`, a cancel through `recordRunCancelled`. Both refund.
5. Reading a run (`getBenchmark`) calls `reconcileWithJob`: a run whose job ended without recording it is failed (or cancelled) and refunded.
6. Repeat runs: the **Schedule** panel on the benchmark's page (`src/lib/features/benchmarks/ui/BenchmarkSchedulePanel.svelte`) saves `schedule` on the definition through `src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/schedule.ts` (`benchmark.run`; active benchmarks only, copies don't inherit it). Maintenance (see 10) calls `runDueBenchmarks` in `src/lib/features/benchmarks/workflows/runs/benchmark-scheduler.ts`: it claims each due benchmark by setting `schedule.lastRunAt`, then starts a run with trigger `scheduled`, charged and refunded like any other. The first comes one interval after scheduling. The org's run limit holds back a faster choice (see 13). A run that can't start leaves the reason in `schedule.problem`, charges nothing and is tried again one interval later. A benchmark with a run in progress waits; archived benchmarks, archived projects and suspended orgs are skipped.
7. Stale jobs: the maintenance command (see 10) calls `reconcileStaleExecutionJobs` in `src/lib/features/operations/reconcile-stale-jobs.ts`.
8. After the run: recommendation, approval (`approve-model.ts`), drift watch (see 13).
   - A run's results page (`/benchmark/<id>/runs/<runId>`: `ProjectBenchmarkRunResultsPage.svelte` around `src/lib/features/benchmarks/ui/BenchmarkResultsDashboard.svelte`) is headed "Run #N · name" with a status badge and date, models, examples and dataset; the breadcrumb ends "Run #N", and an older run links to the latest. Its ⋯ menu holds **Copy to new benchmark** and **Add a model to a collection** (a dialog). The **Overview** tab leads with a short **Decision** panel: the leading, waiting or approved model, its main score with its margin and number of examples, and one next step (**Choose this model**, final at once with a written reason; **Submit for approval** where the organization requires approvals, see 06; or **Review**, which goes to the details below). Then **Results by model**: the leader and the proposed or approved model are badged, the best score per column is bold, a click on a column header sorts by it (best first, then reversed, then back to the ranking), and a sample (mock) run says once that nothing was called. Each model that is best on score, cost or value has its own **Choose** or **Submit** button there, with its projected monthly cost when workload planning is set; a run can't put forward the others. A model approved here and later replaced reads **Approval replaced** and can be chosen again. **Decision details** comes under the results: the waiting proposal (`RecommendationApprovalPanel.svelte`: approve, request changes, reject, withdraw, discussion), the approved model's watch switch and "Link run dataset" prompt, and the collapsed **Decision record** (timeline and comments, `BenchmarkDecisionRecord.svelte`, from `GET /api/orgs/<org>/decisions/<benchmark>`). The **Records** tab lists one row per example with each model's average score (`modelScoreChips`); a score under 65% (`LOW_SCORE`) is marked Low, a failed call Failed. **Show** picks All, Low scores or Failed (`isLowScoreResult`, `isFailedResult`, counted in examples). Low scores and Failed keep whole examples, so a weak answer shows beside the other models' answers, and sort lowest score first; a low answer's badge names its weakest score (`weakestScore`). Low scores opens with a summary (`lowScoreSummary`): low answers and examples, which scores and which models, each a link that narrows the list (`lowMetric` in `CaseFilters`, or the model). The Overview links to it under the results table. Model and Order (dataset order or lowest score first, `sortSampleGroups`) sit beside Show, and tag, status and a minimum % under **More filters**, with **Clear filters**. The open tab is in the URL: `#records`, or `#low-scores` for Records showing low scores (old links keep working). An opened example (`#records/6` links straight to it; Previous / Next example and Hide sit under it) shows its tags and case id, the expected output, then each model's answer side by side: its scores, each with a one-line reason (`scoreReason` in `score-reasons.ts`: the expected words an overlap score missed, or the judge's reason), criteria, "20 ms · 35 tokens (11 in, 24 out) · $0.001048", and **Details** (retrieved context, evaluator evidence). In overlap-scored runs the expected output marks the words the answer you point at or tap leaves out (`.text-mark`). `BenchmarkCaseDetail.svelte` is shared with the example showcase. Metric names come from the catalogue everywhere (`benchmarkMetricLabel` in `metric-labels.ts`): `accuracy` is **Reference overlap**, word overlap with the expected answer (`text-overlap.ts`, shared with the scorer), not correctness. Inputs show as text: a one-field JSON input shows its value, others `key: value` lines (`inputPreview`). All of these helpers are in `production-benchmark-analysis.ts`. A queued, running or failed run shows a panel with progress, or the failure and **Run again**.
   - A proposal made from run results is stored on that **run** (`recommendation`); only an approval is copied to the benchmark (`setApprovedModel`). Client code finds a waiting proposal with `pendingProposal` (`src/lib/find/pending-proposal.ts`), which reads the benchmark and its runs.
   - Approvals have no page of their own: they are on the Model Comparison tab, under **Approved models and decision history** (`src/components/find/ProjectApprovalsSummary.svelte`). **Review** on the line above the list opens it, or goes straight to the test when only one waits. It has **Waiting for approval** (dataset test picks with **Review**, and choices without a dataset test that open in place to approve, request changes or withdraw), **Approved models** per scenario, and the decision history. Decision notifications link to the test's own page.
   - A benchmark's own page (`/benchmark/<id>`, `src/lib/features/benchmarks/ui/ProjectBenchmarkDetailPage.svelte`) leads with a status badge and a **Where it stands** panel from `benchmarkStanding` (`benchmark-standing.ts`): archived, running (progress and Cancel), draft (what's missing, Continue setup), latest run failed (Run again), awaiting approval or changes requested (the proposed model, linking to the run's results), approved or watching (with the watch panel below), results without a pick (the leading model, Review results), or not run yet. Then run history, then setup. Delete and discard ask in `ConfirmDialog`. A run id opened here redirects to that run's results; dashboard activity links runs straight there.
   - An approval without a benchmark (`kind: "decision"`) has its own page at `/benchmark/<id>` (`DecisionWithoutBenchmarkView.svelte`): the review panel while it waits; afterwards the model, comparison, reason and status. Its watch panel and decision record are below.
   - A test started from a comparison's **Dataset test** tab belongs to that comparison and shares its row in the list (see 06). `POST benchmarks` with `sourceMatchId` takes the comparison's models; `sourceInferenceIds` limits it to some of them, from any run, and refuses models that aren't in the comparison (400).

## Data

| Collection | Notes |
| --- | --- |
| `benchmarks` | `status`, `progress`, `errorMessage`, `failureCode`, `failureSource` (`worker`, `result_persist`), `sourceMatch` (the Quick Compare it came from); the charge is only in `creditUsageRecords` (reason `benchmark_run`) |
| `jobQueue` | The `benchmark_run` job: `payload.benchmarkId`, `status`, `attempts`, `lastError` |
| `benchmarkUnitCheckpoints` | Finished units of a running job; deleted when the job ends, else expire after 14 days |
| `benchmarkResults`, `benchmarkTraces`, `benchmarkArtifacts` | Scores and traces |
| `creditUsageRecords` | Charge, and a refund if the run failed or was cancelled |

## Settings

Run limits decide how often a benchmark may repeat: Admin → Run limits for the platform (weekly until changed), Settings → Governance for one org. Runs started by hand aren't limited.

`INFERENCE_MODE`: `live` calls providers; `mock` runs the real scoring against a deterministic mock model (models score differently, nothing is called). It defaults to live in production or when `LLM_OVERRIDE_URL` is set. `LLM_OVERRIDE_URL` sends every call (chat and embeddings) to one local OpenAI-compatible server. A worker must be running: `pnpm dev:worker`, or `ROLE=all`. Run settings on the benchmark, with their limits in `src/lib/features/benchmarks/workflows/runs/run-controls.ts`: `runsPerSample` (1–10), `temperature` (0–2), `seed` (not sent to Anthropic), `parameters.max_tokens` (longest answer), `concurrency` (1–8, default 8; a higher saved value is lowered), `timeoutSeconds` (per answer), `maxRetries` (default 2), `budget` (per answer). Seed, longest answer and timeout apply to the models compared, not the judge. Judge and metric settings: `docs/02-architecture/07-benchmark-scoring.md`.

## Test it

- Unit: `npx vitest run src/lib/features/benchmarks src/test/modules/benchmark-runtime src/lib/features/operations`.
- E2E: `pnpm test:e2e aiml-engineer.spec.ts engineering-leader.spec.ts`.
- Manual: with a worker running in mock mode, start a benchmark with 1 model and a 4-case dataset. Expect "completed" within a minute and the estimated credits charged.

## Debug it

1. `db.benchmarks.findOne({_id: <id>}, {status:1, progress:1, updatedAt:1, errorMessage:1, failureDetail:1})`
2. `db.jobQueue.find({type: "benchmark_run", "payload.benchmarkId": "<id>"}).sort({createdAt:-1}).limit(1)`: `status`, `attempts`, `lastError`, `leaseExpiresAt`.
3. `db.benchmarkUnitCheckpoints.countDocuments({jobId: <jobId>, state: "succeeded"})` shows how far a running job got.
4. Worker logs (`component: "job-worker"`).

Platform Ops (`/app/admin/ops`) shows the run and its queued job, and can cancel it.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| A scheduled benchmark didn't run | Not due yet at the limit in force, a run in progress, an archived project, or it couldn't start | The Schedule panel shows the next run and the last problem; `db.benchmarks.findOne({_id: <id>}, {schedule: 1, status: 1})` |
| "Temperature must be…" or another setting named | A saved setting is out of range; the run is refused before any charge | Correct it under **Change scoring** → Advanced |
| "Insufficient credits" | Balance below the estimate | Top up (see 09) |
| 409 "This benchmark is already running." | A job for it is still queued or running | Wait, or cancel it |
| Stays "queued" | No worker is running | Start one; the job runs when it does |
| Cost shows "—" for a model, and it is never "Lowest cost" or "Best value" | The model has no fixed price: OpenRouter lists its routers (Auto Router and others) at -1, which the registry stores as a negative price. `metadata.cost` is null unless the provider reported what the call cost (`hasKnownPrice` and `sumCosts` in `src/lib/features/model-registry/workflows/catalog/model-pricing.ts`). It also fails a per-request or monthly budget | None needed. A live OpenRouter run reports the real cost. A negative cost on an old run: run `pnpm db:migrate` (migration 049) |
| Failed, `failureDetail` "unsupported benchmark metric(s)…" | A metric id the runtime doesn't know | Fix the benchmark's metrics |
| Failed, "…no longer kept" | A case file was deleted after the dataset was saved | Re-upload the file or drop the case |
| Failed with provider errors | Key, rate limit or model removed | Check the provider's key in Settings (see 02) |
| Failed, source `result_persist` | Units ran but results could not be stored | Check MongoDB; run again (credits were refunded) |
| Every model scores about the same, no provider calls | `INFERENCE_MODE` is `mock` | Set `INFERENCE_MODE=live` and restart the worker |

## Undo

Cancel a queued or running benchmark: DELETE on `src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId].ts` (`cancelBenchmark`). It asks the job to stop, marks the run cancelled and refunds in the same request: the smaller of the run's estimated cost and the charge not yet refunded. If the run's dataset or config is missing, the run is still marked cancelled but the refund throws and nothing is refunded. Only queued or running runs can be cancelled; others get `INVALID_STATE`. Completed runs can't be undone; archive them with `src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/lifecycle.ts`.
