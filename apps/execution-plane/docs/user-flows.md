# User flows

People never call this service. They click in the web app. The control plane writes MongoDB, then this process runs the job. These flows are the ones you have to keep working when you change a handler or a runner.

Job ids are the control plane's document ids, sent as strings:

| Product object | Mongo collection owner | Id field on the submit body | Poll path |
|----------------|------------------------|-----------------------------|-----------|
| Benchmark run | `BenchmarkService` | `run_id` | `/evals/{run_id}/...` |
| Golden synthesis job | `GoldenSynthesisService` | `job_id` | `/synthesis/{job_id}/...` |
| Quick Compare trial | `QuickCompareService` | `job_id` | `/quick-compare/{job_id}/...` |

Credits, audit rows, and the documents the UI reads are control-plane concerns. This service never refunds anything. If submit throws, the web service refunds. A restart resumes a stored non-terminal job. If the row is actually gone, the next sync gets `404` and the web client reads `not_found` from FastAPI `detail`.

## Run a benchmark

A member starts a run from a benchmark definition. `BenchmarkService` loads samples and models, deducts credits, then submits.

```
Browser
  → BenchmarkService.start (control plane)
       deduct credits
       buildEvalSubmitPayload
         run_id = benchmark id
         dataset.samples = [{ input, expected_output }]
         model_ids, models, runs_per_sample
         eval_config.metadata.mock_scenario   only if MOCK_DEFAULT_SCENARIO is set
       POST /evals/run
  ← 202 { job_id, status: "queued", scenario? | mode: "runtime" }
       Mongo status = queued
```

What this service does next:

1. Rejects a second submit while that id is `queued` or `running` (`409 job_already_active`).
2. If `mock_scenario` was sent, sleeps through the named scenario and stores generated rows. No per-sample scoring.
3. If it was not sent, `BenchmarkRuntime` scores every sample against every model, `runs_per_sample` times. `EXEC_INFERENCE_MODE=mock` uses `MockInferenceClient`. `live` calls the provider chat client with the credentials on each model.

The UI does not hold the HTTP connection open. Later page loads call `BenchmarkService.syncFromBackend`, which:

1. `GET /evals/{id}/status`
2. Copies `status` and turns `progress` (0 to 1) back into `{ completed, total }` using the work total stored on the benchmark (`models × samples × runs_per_sample`).
3. On `completed`, `GET /evals/{id}/results` and writes `summary` plus per-row `results` to Mongo.
4. On `failed` or `cancelled`, stores `error_message` and stops polling.

`GET .../results` before `completed` is `409 results_not_ready`. The sync code must not treat that as a failed run.

Trace events exist only for runtime jobs, and only after the run reaches `completed`. `GET /evals/{id}/trace` is safe earlier; it returns `"events": []`. Mock scenarios never fill the trace.

## Cancel a benchmark

`BenchmarkService.cancelBenchmark` allows cancel only while Mongo status is `queued` or `running`. It `POST /evals/{id}/cancel`, then syncs, then forces Mongo to `cancelled` even if the HTTP call failed.

On this service, cancel sets `abort_event` and cancels the asyncio task. The runner's `CancelledError` handler writes status `cancelled`. A cancel that arrives after `completed` still returns `{ "cancelled": true }` because the job exists, but the eval handler does not overwrite `completed`.

`success-realistic` can run for minutes. `cancel-while-running` stays in `running` for up to 30 seconds so a test can hit cancel. The runtime checks the abort flag between units and inside each unit.

## Synthesize a golden dataset

A member supplies pasted contexts or uploaded documents and asks for draft Q&A pairs. `GoldenSynthesisService` creates the Mongo job first (`status: queued`), then submits. `executionJobId` is the same string as the Mongo id.

```
Browser
  → GoldenSynthesisService
       create job in Mongo
       POST /synthesis/run
         job_id, organization_id
         mode: "from_contexts" | "from_documents" | "from_images" | "draft_criteria"
         provider: "deepeval" (stored on the draft; the live runner calls the chat client, not a DeepEval library)
         contexts and/or documents[]
         options.max_goldens_per_context (default 2, max 20)
         options.include_expected_output (default true)
  ← 202 { job_id, status: "queued" }
```

`EXEC_SYNTHESIS_MODE=mock` moves `parsing` → `generating` → `ready_for_review` in a few hundred milliseconds. `live` fetches each document and generates drafts with the provider. `syncJob` on the control plane:

- `ready_for_review`: `GET /synthesis/{id}/results`, map `draft_samples` into the job, charge credits from the draft count.
- `failed` or `cancelled`: copy `error_message`.
- anything else: copy `status` and `progress` and keep polling.

Mock `from_documents` does not download `download_url`. Each document becomes two placeholder sentences that include `original_name`. Live mode GETs `download_url` and generates drafts from the text. Review and commit happen entirely in the control plane (`commitJob`). This service has no commit route. After commit, Mongo status becomes `committed`, which is not a status this service ever returns.

Sending no contexts and no documents fails the job with `No contexts or documents provided`. That is a `failed` job, not a `422`. The body was valid; the runner rejected the combination.

## Trial models (Quick Compare)

A member picks a prompt, optional context, and a set of models. `QuickCompareService` resolves models against the org compliance policy, deducts credits, creates the trial, then submits. `metadata.mock_scenario` is sent only when the caller passes `input.mockScenario`. The web app does not copy `MOCK_DEFAULT_SCENARIO` onto this payload the way benchmarks do.

```
Browser
  → QuickCompareService
       create trial, deduct credits
       POST /quick-compare/run
         job_id = trial id
         prompt, context?
         models[{ inference_id, display_name?, provider_slug? }]
  ← 202 { job_id, status: "queued", scenario }
```

`scenario` in that `202` tells you which branch ran:

| `scenario` value | Branch |
|------------------|--------|
| whatever was in `metadata.mock_scenario` | mock runner |
| `openrouter` | live chat. Requires the feature flag and `OPENROUTER_API_KEY`, and no mock scenario |
| `success-realistic` (or `EXEC_DEFAULT_SCENARIO`) | mock runner, flag off or key missing |

`syncFromBackend` polls status. On `completed` it reads `outputs`. Each output has `inference_id` plus either `text` or `error`. A trial where some models failed is still `completed`, with `error_message` like `1 of 2 models failed`. A trial where every model failed is `failed`. The results route will not return that body; admin `GET /admin/jobs/quick-compare/{id}` still includes `outputs`.

A `404` from status marks the trial failed and refunds credits. `QuickCompareService` checks the HTTP status only, so the FastAPI `detail` wrapper does not block that branch. Benchmark sync is stricter: it refunds only when `err.code === "not_found"`, and the current client never sets that code for this service. See the error-envelope note in the [API reference](./api-reference.md).

Cancel is `POST /quick-compare/{id}/cancel`. The handler writes `cancelled` immediately when the job exists, including after a successful finish. The product path only cancels non-terminal trials.

Live calls put `context` in the system message and `prompt` in the user message. An inference id without a `/`, or one that starts with `__id/`, fails that model only (`Model id is not an OpenRouter id`). The other models still run.

## Operator inspection

There is no product screen that owns these routes yet. They exist so you can see process memory without guessing.

```
GET /admin/overview
GET /admin/jobs/evals
GET /admin/jobs/evals/{job_id}
GET /admin/jobs/synthesis
GET /admin/jobs/synthesis/{job_id}
GET /admin/jobs/quick-compare
GET /admin/jobs/quick-compare/{job_id}
```

Same bearer token as the job APIs. Detail payloads include the original submit body. Treat that as sensitive: prompts, dataset samples, and organization ids are in memory until the process exits.

`apps/control-plane/src/lib/modules/admin/ops.service.ts` talks to the job clients (`/evals`, `/synthesis`, `/quick-compare`), not to `/admin`. Changing an admin response does not by itself change the ops UI. Changing a job status or results body does.

## Drift re-check

A paid org can watch a benchmark that has an approved model. The daily or weekly scan diffs registry price, status, capabilities, and compliance. That path can alert that another model is cheaper from token prices alone.

If the org sets `publishFunctionalAlerts`, the same scan also submits one eval: the canonical samples, the approved model, and similar eligible models. A savings alert from that run requires the challenger to stay within score tolerance. Details are in [Drift monitoring jobs](./drift-jobs.md). `DriftService.triggerReBenchmark` creates the comparison run and submits it.

## What a restart looks like to a user

The page still shows `queued` or `running` until the next sync. This process resumes the job from the database and the poll continues. Mock scenarios that only sleep start over. Runtime eval, live synthesis, and Quick Compare continue from the last committed unit.

If the row is gone, status returns `404` and the body is `{"detail": {"job_id", "error": "not_found"}}`. The web clients also accept a flat `{ "error": "not_found" }` from the Node mock.

- Benchmark sync fails the run and refunds credits when `statusCode` is 404 and `code` is `not_found`.
- Synthesis sync fails the Mongo job with `Synthesis job not found on execution plane`. Credits are charged later, at commit, so this path does not refund.
- Quick Compare marks the trial failed and refunds on any HTTP 404.

If a job stays `running` with no progress, check that this process is up, that `/readyz` is 200, and that the job row is still non-terminal. Scoring code is the wrong place to start.
