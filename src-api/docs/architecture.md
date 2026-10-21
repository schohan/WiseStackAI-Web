# Architecture

The control plane has to stay a web app: sessions, credits, RBAC, and MongoDB. Evaluation work is bursty and cancelable, and it calls model providers. Putting that work in the request that rendered the page would tie up the web process and make the provider clients impossible to test without the whole app.

The execution plane is the other process. The web app submits a job, gets `202`, and polls. This process stores the job in its own database and runs it on the asyncio loop. A restart resumes non-terminal work from the last checkpoint.

```
┌──────────────────────────────────────────────────────────────┐
│ Web control plane (src/)                                     │
│ EvaluationService, GoldenSynthesisService,                   │
│ ModelMatcherService                                          │
│ MongoDB, credits, audit, UI                                  │
└────────────────────────────┬─────────────────────────────────┘
                             │ HTTP  Bearer INTERNAL_SERVICE_TOKEN
                             │ POST */run   GET */status|results|trace
                             │ POST */cancel
                             ▼
┌──────────────────────────────────────────────────────────────┐
│ Execution plane (src-api/services/execution-plane/)          │
│ FastAPI  ·  JobStore  ·  background tasks                    │
└────────────┬───────────────────────────────┬─────────────────┘
             │ eval / synthesis              │ Model Matcher
             ▼                               ▼
      ProviderInferenceClient          provider chat/completions
      when EXEC_*_MODE=live            when the flag and a key are set
      otherwise mock output
```

There is no queue. Poll is how the web app learns status today. Control-plane callbacks are the next phase in [`IMPLEMENTATION-PLAN.md`](../IMPLEMENTATION-PLAN.md): this process will also POST status, trace, and result to the web app. Those routes are not built yet. A missing job is `404` with `error: not_found` inside FastAPI `detail`. The web clients unwrap that. See [User flows](./user-flows.md).

## Constraints that are still in force

1. **Job database, one process at launch.** `JobStore` is created in `lifespan`. SQLite (`EXEC_JOB_DATABASE_URL`, default `sqlite+aiosqlite:///./data/jobs.db`) is for local runs. Production uses Postgres (`postgresql+asyncpg://...`). Registries mirror the store for the running process. Stay on one uvicorn process until a second process is tested against Postgres leases.
2. **No product MongoDB and no user identity.** `organization_id` is an opaque string on the payload. Auth is one shared service token. `EXEC_JOB_SEAL_KEY` is required when any live mode is on. `api_key` values are sealed in the job database and removed after a terminal status.
3. **Poll is the contract.** Status, results, and traces are GET endpoints. When `EXEC_CONTROL_PLANE_URL` is set, eval runs also POST status, trace, and result to the web app. An empty URL disables those posts. A callback failure does not fail the job.
4. **Contracts are the HTTP surface.** Repo-root `contracts/*.schema.json` is what the web Zod modules mirror. Python checks the same fields with Pydantic models in `app/core/schemas.py`. Extra keys on submit bodies are rejected (`extra="forbid"` on the request models).

## Process startup

`create_app` in `app/main.py` builds the FastAPI app and mounts five routers: health, admin, evals, synthesis, model matcher. `lifespan` loads `Settings.from_env()`, configures structlog JSON logs, opens `JobStore`, and allocates three registries backed by that store. It resumes non-terminal jobs, then starts a lease heartbeat. Shutdown releases leases and closes the store. Tests use the same lifespan with a temporary SQLite file (`tests/conftest.py`).

Settings prefer `EXEC_*` names and fall back to the unprefixed names the web app and the Node mock already use (`INTERNAL_SERVICE_TOKEN`, `MOCK_DEFAULT_SCENARIO`, `OPENROUTER_API_KEY`, and so on). The full table is in [Maintaining the service](./maintaining.md).

## Three job families, one pattern

Each family has its own router, payload parser, registry, and runner. The HTTP shape is the same:

1. Parse JSON. Invalid JSON is `400`.
2. Validate the body. A Pydantic failure is `422` with `schema_violation`.
3. If a non-terminal job with that id already exists, return `409`.
4. `register` a `queued` entry with an `asyncio.Event` used as the cancel flag.
5. `asyncio.create_task` the runner and `attach_task`.
6. Return `202` immediately.

`register` overwrites a previous entry for the same id. A finished job can be submitted again. A job that is still `queued` or `running` cannot.

Cancel sets the abort event and cancels the task if it is still running. Eval cancel leaves the status write to the runner. Synthesis and Model Matcher cancel also write `cancelled` in the HTTP handler when the job exists. `cancel()` returns true for any stored job, including one that already finished, so a late cancel on synthesis or Model Matcher can overwrite a terminal success. The web app only cancels while the control-plane status is `queued` or `running`.

## Evaluation path

`POST /evals/run` chooses the runner in `_mock_scenario_name`:

- If `eval_config.metadata.mock_scenario` is present, look up that name in `app/core/scenarios/`. Unknown names are `400` before the job is stored. The `202` body includes `scenario`.
- If it is absent, run `EvaluationRuntime`. The `202` body includes `"mode": "runtime"`. `Settings.default_scenario` is not consulted here. The argument is unused.

The web app will still send `mock_scenario` when `MOCK_DEFAULT_SCENARIO` is set in its environment (`evaluationBackend.defaultMockScenario` in `src/lib/config.ts`). An unset web env var is what selects the runtime.

### Runtime

`EvaluationRuntime.run` (`app/core/evaluation_runtime.py`):

1. `DatasetNormalizer.normalize` reads `dataset.samples` or `dataset.rows`. A sample needs a string `input`. `expected_output` may be plain text or a JSON object with `expected_tools` / `tools`. An empty record list fails the job with `error_message: "empty_dataset"`. Validation issues (blank input) are logged and do not fail the job.
2. Metrics default to `tool_accuracy`, `completion_rate`, `task_success_rate`. `matching_mode` defaults to `ordered`. `dag` is scored as `flexible`.
3. Work units are `records × model_ids × runs_per_sample`. A semaphore caps in-flight units at `max_concurrent_records_per_run` (default 8).
4. Each unit calls `MockInferenceClient` when `EXEC_INFERENCE_MODE=mock` (the default). Output is deterministic from `sha256(run_id:sample_index:model_id:run_index)`. The client pretends to drop a tool call about 15% of the time when more than one is expected, and mutates one argument about 10% of the time. `EXEC_INFERENCE_MODE=live` uses `ProviderInferenceClient` with the key, adapter, and base URL on the model.
5. `EvaluationEngine.score` compares tool calls (name plus arguments) or, when there are no expected tools, token overlap with `expected_output`. `task_success_rate` is 1 when similarity is at least 0.8 on the text path. An unknown metric name is filled with `tool_accuracy`. The metric `accuracy` uses the text overlap even on the tool path.
6. `ResultAggregator` averages scores per model and ranks models by a composite. `hallucinationRate` is inverted (`1 - value`) before averaging into the composite. Rank 1 is the highest composite. Progress stays at most `0.99` until the run finishes, then `1.0`.
7. Trace events (`agent_message`, `tool_call`, `tool_result`) are buffered in `TraceRecorder` and copied onto the job only when the run completes. A cancelled or failed runtime job has an empty trace list.

### Mock scenarios

`app/core/scenarios/__init__.py` sleeps, then either stores `generate_job_results` output or fails. These runners do not score samples and do not write traces.

| Name | Duration | End state |
|------|----------|-----------|
| `success-fast` | 150 ms | `completed` |
| `success-slow` | 3 s | `completed` |
| `success-realistic` | random 2–10 min, progress tick every 30 s | `completed` |
| `fail-run` | ~200 ms | `failed`, `error_message` `mock_execution_failed` |
| `cancel-while-running` | up to 30 s | `cancelled` if aborted, otherwise `completed` |

`GET /healthz` reports how many of these names exist (`scenarios` count). It does not list them.

## Synthesis path

`POST /synthesis/run` calls `run_live_synthesis` when `EXEC_SYNTHESIS_MODE=live` and the request has no mock scenario. Otherwise it calls `run_mock_synthesis`.

- `from_contexts` uses `contexts` (a list of string lists).
- `from_documents` in the mock runner invents two sentences per document from `original_name`. The live runner GETs `download_url`, reads PDF text with `pypdf` or decodes other bodies as text, and asks the provider chat client for draft rows.

Empty input fails immediately with `error_message` `No contexts or documents provided`. Otherwise the status walk is `queued` → `parsing` → `generating` → `ready_for_review`. Each context yields `max_goldens_per_context` drafts (default 2, max 20). `include_expected_output: false` stores an empty `expected_output`. The control plane commits drafts into a dataset after this service is done. This service never sees that commit.

## Model Matcher path

`POST /model-matcher/run` decides in the handler:

1. `metadata.mock_scenario` set: mock runner with that name.
2. Else if `is_openrouter_model_matcher_enabled` (flag true and `openrouter_api_key` non-empty): `run_live_model_matcher`. The stored scenario name is `openrouter`.
3. Else: mock runner with `settings.default_scenario` (default `success-realistic`).

Flag lookup order in `Settings.from_env`: `FEATURE_OPENROUTER_MODEL_MATCHER`, `EXEC_FEATURE_OPENROUTER_MODEL_MATCHER`, then the older `FEATURE_OPENROUTER_TRIALS` / `EXEC_FEATURE_OPENROUTER_TRIALS`. The first variable that is set wins. Values `true` and `1` enable it.

Live runs call `chat_completion` in `app/core/openrouter_chat.py`:

- Model id must contain `/` and must not start with `__id/`. Anything else raises `OpenRouterChatError` and becomes that model's `error` string.
- Optional `context` is the system message. `prompt` is the user message.
- Timeout defaults to 60 seconds (`openrouter_timeout_ms`).
- Up to 4 models run at once (`MODEL_MATCHER_LIVE_CONCURRENCY`).
- One model failing does not fail the job. The job is `failed` only when every model fails or returns empty text. A mixed result is `completed` and `error_message` is `"N of M models failed"`.
- `GET /model-matcher/{id}/results` requires `completed`. A fully failed job keeps `outputs` on the registry entry (visible to admin detail) but the results route returns `409`.

Mock scenario names that change behavior: `fail-run` (job fails, no outputs), `all-fail`, `partial-fail` (index 0 succeeds, the rest error), `success-fast` (20 ms per model). Any other name, including the default `success-realistic`, sleeps 80 ms per model and succeeds.

## Admin surface

`app/api/admin.py` lists whatever is still in the three registries. It is for operators hitting the service directly or for a future ops view. It uses the same bearer token as the job APIs. List routes return summaries. Detail routes add the original payload, a preview of the first 5 result rows (or draft samples), and for evals the first 20 trace events. `GET /admin/overview` counts active jobs: eval and Model Matcher active means `queued` or `running`; synthesis active means `queued`, `parsing`, or `generating`. The `scenarios` field on overview is the set of `scenario_name` values currently stored on eval jobs, not the catalog from `list_scenarios()`.

## What this design gives up

- **Single process.** Two uvicorn workers without Postgres can claim the same SQLite row. Launch with one process. Postgres `FOR UPDATE SKIP LOCKED` is what makes a second process safe, and that still needs a deploy test.
- **Live mode is opt-in.** `EXEC_INFERENCE_MODE` and `EXEC_SYNTHESIS_MODE` default to `mock`. A web process with `MOCK_DEFAULT_SCENARIO` set never reaches the eval runtime.
- **Generated models.** `schemas.py` can drift from `contracts/` because the generator output is not what the handlers import.

## Drift monitoring

Scheduled drift does not run inside this process. When an org sets `publishFunctionalAlerts`, the control plane submits a normal `POST /evals/run` for the champion and similar models, then keeps a challenger only when scores stay within tolerance. This service has no drift route. The contract and the publish flag are in [Drift monitoring jobs](./drift-jobs.md).

## Where to change things

| You want to | Start here |
|-------------|------------|
| Add or rename a route | `app/api/*.py`, then the matching client under `src/lib/modules/` |
| Change submit fields | `contracts/*.schema.json`, `app/core/schemas.py`, the parser in `*_submit_payload.py`, the web Zod module |
| Change scoring | `app/core/evaluation_engine.py` and `tests/test_evaluation_engine.py` |
| Call a real eval provider | Set `EXEC_INFERENCE_MODE=live`. The client is `ProviderInferenceClient` in `app/core/inference_client.py` |
| Fetch synthesis documents | `app/core/synthesis_live_runner.py` when `EXEC_SYNTHESIS_MODE=live` |
| Change how jobs are stored | `app/core/job_store.py`. Keep `get` / `set_status` / `cancel` behavior, including terminal-status rules in the handlers |
