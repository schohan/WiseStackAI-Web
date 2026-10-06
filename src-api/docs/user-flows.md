# User flows

People never call this service. They click in the web app. The control plane writes MongoDB, then this process runs the job. These flows are the ones you have to keep working when you change a handler or a runner.

Job ids are the control plane's document ids, sent as strings:

| Product object | Mongo collection owner | Id field on the submit body | Poll path |
|----------------|------------------------|-----------------------------|-----------|
| Evaluation run | `EvaluationService` | `run_id` | `/evals/{run_id}/...` |
| Golden synthesis job | `GoldenSynthesisService` | `job_id` | `/synthesis/{job_id}/...` |
| Model Matcher trial | `ModelMatcherService` | `job_id` | `/model-matcher/{job_id}/...` |

Credits, audit rows, and the documents the UI reads are control-plane concerns. This service never refunds anything. If submit throws, the web service refunds. If the process restarts, the next sync has to notice the job is gone.

## Run an evaluation

A member starts a run from an evaluation definition. `EvaluationService` loads samples and models, deducts credits, then submits.

```
Browser
  → EvaluationService.start (control plane)
       deduct credits
       buildEvalSubmitPayload
         run_id = evaluation id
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
3. If it was not sent, `EvaluationRuntime` scores every sample against every model, `runs_per_sample` times, using `MockInferenceClient`.

The UI does not hold the HTTP connection open. Later page loads call `EvaluationService.syncFromBackend`, which:

1. `GET /evals/{id}/status`
2. Copies `status` and turns `progress` (0 to 1) back into `{ completed, total }` using the work total stored on the evaluation (`models × samples × runs_per_sample`).
3. On `completed`, `GET /evals/{id}/results` and writes `summary` plus per-row `results` to Mongo.
4. On `failed` or `cancelled`, stores `error_message` and stops polling.

`GET .../results` before `completed` is `409 results_not_ready`. The sync code must not treat that as a failed run.

Trace events exist only for runtime jobs, and only after the run reaches `completed`. `GET /evals/{id}/trace` is safe earlier; it returns `"events": []`. Mock scenarios never fill the trace.

## Cancel an evaluation

`EvaluationService.cancelEvaluation` allows cancel only while Mongo status is `queued` or `running`. It `POST /evals/{id}/cancel`, then syncs, then forces Mongo to `cancelled` even if the HTTP call failed.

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
         mode: "from_contexts" | "from_documents"
         provider: "deepeval" (recorded, not called)
         contexts and/or documents[]
         options.max_goldens_per_context (default 2, max 20)
         options.include_expected_output (default true)
  ← 202 { job_id, status: "queued" }
```

The mock runner moves `parsing` → `generating` → `ready_for_review` in a few hundred milliseconds. `syncJob` on the control plane:

- `ready_for_review`: `GET /synthesis/{id}/results`, map `draft_samples` into the job, charge credits from the draft count.
- `failed` or `cancelled`: copy `error_message`.
- anything else: copy `status` and `progress` and keep polling.

`from_documents` does not download `download_url`. Each document becomes two placeholder sentences that include `original_name`. Review and commit happen entirely in the control plane (`commitJob`). This service has no commit route. After commit, Mongo status becomes `committed`, which is not a status this service ever returns.

Sending no contexts and no documents fails the job with `No contexts or documents provided`. That is a `failed` job, not a `422`. The body was valid; the runner rejected the combination.

## Trial models (Model Matcher)

A member picks a prompt, optional context, and a set of models. `ModelMatcherService` resolves models against the org compliance policy, deducts credits, creates the trial, then submits. `metadata.mock_scenario` is sent only when the caller passes `input.mockScenario`. The web app does not copy `MOCK_DEFAULT_SCENARIO` onto this payload the way evaluations do.

```
Browser
  → ModelMatcherService
       create trial, deduct credits
       POST /model-matcher/run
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

`syncFromBackend` polls status. On `completed` it reads `outputs`. Each output has `inference_id` plus either `text` or `error`. A trial where some models failed is still `completed`, with `error_message` like `1 of 2 models failed`. A trial where every model failed is `failed`. The results route will not return that body; admin `GET /admin/jobs/model-matcher/{id}` still includes `outputs`.

A `404` from status marks the trial failed and refunds credits. `ModelMatcherService` checks the HTTP status only, so the FastAPI `detail` wrapper does not block that branch. Evaluation sync is stricter: it refunds only when `err.code === "not_found"`, and the current client never sets that code for this service. See the error-envelope note in the [API reference](./api-reference.md).

Cancel is `POST /model-matcher/{id}/cancel`. The handler writes `cancelled` immediately when the job exists, including after a successful finish. The product path only cancels non-terminal trials.

Live calls put `context` in the system message and `prompt` in the user message. An inference id without a `/`, or one that starts with `__id/`, fails that model only (`Model id is not an OpenRouter id`). The other models still run.

## Operator inspection

There is no product screen that owns these routes yet. They exist so you can see process memory without guessing.

```
GET /admin/overview
GET /admin/jobs/evals
GET /admin/jobs/evals/{job_id}
GET /admin/jobs/synthesis
GET /admin/jobs/synthesis/{job_id}
GET /admin/jobs/model-matcher
GET /admin/jobs/model-matcher/{job_id}
```

Same bearer token as the job APIs. Detail payloads include the original submit body. Treat that as sensitive: prompts, dataset samples, and organization ids are in memory until the process exits.

`src/lib/modules/admin/ops.service.ts` talks to the job clients (`/evals`, `/synthesis`, `/model-matcher`), not to `/admin`. Changing an admin response does not by itself change the ops UI. Changing a job status or results body does.

## Drift re-check

A paid org can watch an evaluation that has a champion. The daily or weekly scan diffs registry price, status, capabilities, and compliance. That path can alert that another model is cheaper from token prices alone.

If the org sets `publishFunctionalAlerts`, the same scan also submits one eval: the canonical samples, the champion, and similar eligible models. A savings alert from that run requires the challenger to stay within score tolerance. Details are in [Drift monitoring jobs](./drift-jobs.md). `DriftService.triggerReEvaluation` creates the comparison run and submits it.

## What a restart looks like to a user

The page still shows `queued` or `running`, because that status is in Mongo. The next sync calls this process and gets `404`.

- Model Matcher marks the trial failed and refunds, because it treats every `404` as a missing job.
- Evaluation refunds only when the client sets `code` to `not_found`. The Python body is `{"detail": {"job_id", "error": "not_found"}}`. The TypeScript client reads a top-level `error`, so `code` stays unset and the evaluation stays `running` with credits still charged. The Node mock returns the flat object, and that refund branch does run.
- Synthesis has no `404` handler in `syncJob`. The error propagates.

If you are debugging "stuck running after a restart," check which process is on port 8001 and which job family it is before you change scoring code.
