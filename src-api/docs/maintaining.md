# Maintaining the service

How to run the execution plane, prove a change, and edit the pieces that break the web app if you get them wrong.

Service root: `src-api/services/execution-plane/`. Python `>= 3.12`. Package name `wisestack-execution-plane`.

## How to run it locally

You need a virtualenv with the project installed. From the service directory:

```bash
cd src-api/services/execution-plane
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
```

Start the API:

```bash
# from the repo root, if .venv already exists at
# src-api/services/execution-plane/.venv
pnpm bg:py
```

That script runs uvicorn on `0.0.0.0:8001` with `--reload`. Equivalent:

```bash
cd src-api/services/execution-plane
.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
```

Point the web app at it (repo-root `.env`):

```env
EXECUTION_PLANE_URL=http://localhost:8001
INTERNAL_SERVICE_TOKEN=dev-token
```

Leave `MOCK_DEFAULT_SCENARIO` unset if you want evaluation clicks to hit `EvaluationRuntime`. If that variable is set, the web app sends `eval_config.metadata.mock_scenario` and this service takes the mock branch. Model Matcher does not read that variable from the web app. It goes live only when the flag and API key below are set.

Check liveness:

```bash
curl -s http://localhost:8001/healthz
# {"status":"ok","scenarios":5}
```

Submit one runtime eval:

```bash
curl -s -D - http://localhost:8001/evals/run \
  -H "authorization: Bearer dev-token" \
  -H "content-type: application/json" \
  -d '{
    "run_id": "run_local_1",
    "dataset": {"samples": [{"input": "What is 2+2?", "expected_output": "4"}]},
    "agent_config": {"organization_id": "org_1", "model_id": "model_a", "provider_id": "openai"},
    "model_ids": ["model_a"]
  }'
```

Expect `202` and `"mode": "runtime"`. Then:

```bash
curl -s http://localhost:8001/evals/run_local_1/status \
  -H "authorization: Bearer dev-token"
curl -s http://localhost:8001/evals/run_local_1/results \
  -H "authorization: Bearer dev-token"
```

The second call returns `409` until `status` is `completed`. A one-sample runtime job finishes in well under a second.

The container image (`Dockerfile`) is `python:3.12-slim`, user id `10001`, `EXPOSE 8001`, and the same uvicorn command without `--reload`. It does not load a `.env` file. Pass environment variables in at run time.

## How to run the tests

```bash
# repo root
pnpm test:bg:py

# or
cd src-api/services/execution-plane
.venv/bin/python -m pytest
```

Tests use `httpx.ASGITransport`. They do not bind port 8001. Each test gets empty registries via the `client` fixture. Auth header in tests is `Bearer test-token` (`tests/conftest.py`).

Lint, from the service directory:

```bash
ruff check .
black --check .
```

Line length is 100. `asyncio_mode` is `auto`.

When you change a route, update the test next to it:

| Area | Test file |
|------|-----------|
| Eval HTTP | `tests/test_api_evals.py` |
| Synthesis HTTP | `tests/test_api_synthesis.py` |
| Model Matcher HTTP | `tests/test_api_model_matcher.py` |
| Admin HTTP | `tests/test_api_admin.py` |
| Submit parsing | `tests/test_submit_payload.py` |
| Scoring | `tests/test_evaluation_engine.py` |
| Runtime | `tests/test_evaluation_runtime.py` |
| Dataset shapes | `tests/test_dataset_normalizer.py` |
| Mock inference | `tests/test_inference_client.py` |
| OpenRouter client | `tests/test_openrouter_chat.py` |
| Scenario names | `tests/test_scenarios.py` |
| Result rows | `tests/test_result_generator.py` |
| Durable jobs | `tests/test_durable_jobs.py` |

OpenRouter tests pass a fake transport into `chat_completion`. Do not add a test that calls `https://openrouter.ai` by default.

## How to change a submit field

Do all of these in one change. Skipping one side is how the web app and this service drift.

1. Edit the JSON Schema in `contracts/`.
2. Edit the Pydantic model in `app/core/schemas.py`. Request models use `extra="forbid"` unless the field is `agent_config` or `eval_config` (`extra="allow"`).
3. If the field is outside `EvalRunRequest` (the eval base), thread it through `parse_eval_submit_payload`. Synthesis and Model Matcher parsers validate the whole model in one `model_validate`.
4. Update the Zod mirror in `src/lib/modules/cross-service-contracts/` and the client schema that parses the response.
5. Update the service that builds the body (`buildEvalSubmitPayload`, `GoldenSynthesisService.buildBackendPayload`, `ModelMatcherService` submit).

`scripts/generate-schemas.sh` writes `app/core/schemas_generated.py`. The app does not import that module. Generating it does not change validation. Wire it in only if you are ready to replace `schemas.py` and fix every test that constructs models by hand.

## How to add an eval mock scenario

1. Add an async function in `app/core/scenarios/__init__.py` with the same `ctx` dict the others use (`payload`, `registry`, `abort_event`).
2. Register it in `SCENARIOS`. The key is the string callers put in `metadata.mock_scenario`.
3. On cancel, let `CancelledError` propagate out of `_sleep_ms` and set status `cancelled` in the handler. If you swallow it, the job stays `running` after abort.
4. Add a case in `tests/test_scenarios.py`. `GET /healthz` will report one more scenario with no further change.

Do not use `success-realistic` in tests. It sleeps for minutes.

## How to turn on live Model Matcher

Both must be true: the flag, and a non-empty API key. In `Settings.from_env` the first flag variable that is set wins, even if the value is `false`.

```env
FEATURE_OPENROUTER_MODEL_MATCHER=true
OPENROUTER_API_KEY=your-key
```

Accepted flag names, in lookup order: `FEATURE_OPENROUTER_MODEL_MATCHER`, `EXEC_FEATURE_OPENROUTER_MODEL_MATCHER`, `FEATURE_OPENROUTER_TRIALS`, `EXEC_FEATURE_OPENROUTER_TRIALS`. Values `true` and `1` enable. Anything else disables.

Optional:

| Variable | Default |
|----------|---------|
| `OPENROUTER_CHAT_URL` or `EXEC_OPENROUTER_CHAT_URL` | `https://openrouter.ai/api/v1/chat/completions` |
| `OPENROUTER_HTTP_REFERER` or `EXEC_OPENROUTER_HTTP_REFERER` | `https://wisestackai.com` |
| `OPENROUTER_APP_TITLE` or `EXEC_OPENROUTER_APP_TITLE` | `WiseStackAI Model Matcher` |
| `OPENROUTER_TIMEOUT_MS` or `EXEC_OPENROUTER_TIMEOUT_MS` | `60000` |

A request that includes `metadata.mock_scenario` stays on the mock runner even when the flag is on. Use that when you need a deterministic trial against a live-configured process.

Inference ids must look like `provider/model`. Ids that start with `__id/` are rejected per model.

## Configuration reference

`Settings.from_env` in `app/config.py`. `EXEC_` prefixed values win over the unprefixed alias when both are read from the pairs below. Defaults apply when neither is set.

| Setting | Env (preferred, then alias) | Default |
|---------|-----------------------------|---------|
| `internal_service_token` | `EXEC_INTERNAL_SERVICE_TOKEN`, `INTERNAL_SERVICE_TOKEN` | `dev-token` |
| `default_scenario` | `EXEC_DEFAULT_SCENARIO`, `MOCK_DEFAULT_SCENARIO` | `success-realistic` |
| `log_level` | `EXEC_LOG_LEVEL`, `MOCK_LOG_LEVEL` | `INFO` |
| `log_sink` | `EXEC_LOG_SINK`, `LOG_SINK` | `stdout` (`file` or `splunk`) |
| `log_dir` | `EXEC_LOG_DIR`, `LOG_DIR` | `./logs` (relative to the service directory; local file mode uses `../../../logs`) |
| `log_file_name` | `EXEC_LOG_FILE_NAME`, `LOG_FILE_NAME` | `execution-plane.log` |
| `log_max_bytes` | `EXEC_LOG_MAX_BYTES`, `LOG_FILE_MAX_BYTES` | `10MB` (`10mb`, `1GB`; a bare number is bytes) |
| `log_backup_count` | `EXEC_LOG_BACKUP_COUNT`, `LOG_FILE_BACKUP_COUNT` | `10` |
| `splunk_hec_url` | `EXEC_SPLUNK_HEC_URL`, `SPLUNK_HEC_URL` | empty; required for `splunk` |
| `splunk_hec_token` | `EXEC_SPLUNK_HEC_TOKEN`, `SPLUNK_HEC_TOKEN` | empty; required for `splunk` |
| `host` | `EXEC_HOST`, `MOCK_EXECUTION_PLANE_HOST` | `0.0.0.0` |
| `port` | `EXEC_PORT`, `MOCK_EXECUTION_PLANE_PORT` | `8001` |
| `max_concurrent_records_per_run` | `EXEC_MAX_CONCURRENT_RECORDS_PER_RUN` | `8` |
| OpenRouter flag | see the live section above | off |
| `openrouter_api_key` | `EXEC_OPENROUTER_API_KEY`, `OPENROUTER_API_KEY` | unset |
| `inference_mode` | `EXEC_INFERENCE_MODE` | `mock` |
| `synthesis_mode` | `EXEC_SYNTHESIS_MODE` | `mock` |
| `job_database_url` | `EXEC_JOB_DATABASE_URL` | `sqlite+aiosqlite:///./data/jobs.db` |
| `job_seal_key` | `EXEC_JOB_SEAL_KEY` | unset; required when any live mode is on |
| `job_lease_seconds` | `EXEC_JOB_LEASE_SECONDS` | `60` |
| `unit_max_attempts` | `EXEC_UNIT_MAX_ATTEMPTS` | `3` |

`default_scenario` selects the Model Matcher mock when live mode is off and the request has no `mock_scenario`. It does not select the eval runner. Eval mock vs runtime is only `metadata.mock_scenario` on that request.

`host` and `port` are stored on settings. The `pnpm bg:py` script ignores them and binds `8001` itself. A non-default port has to be passed to uvicorn and to `EXECUTION_PLANE_URL` together.

Logs are JSON via structlog. `log_sink` chooses one destination. `stdout` is the process console. `file` writes `log_dir/log_file_name` and rotates at `log_max_bytes` (`10MB`, `10mb`, or `1GB`), keeping `log_backup_count` completed files. A relative `log_dir` is resolved from the service directory when that directory contains `pyproject.toml`, and from the working directory in the installed image. Local file mode uses `../../../logs`, the repo folder that also holds `control-plane.log`. Production file mode sets both `EXEC_LOG_DIR` and the web `LOG_DIR` to one absolute mount, such as `/var/log/wisestack`. `splunk` posts to a Splunk HTTP Event Collector; the token stays in the request header. A workflow line carries `workflow`, `org_id`, and `run_id` or `job_id` (`workflow_started`, `evaluation running`, `evaluation complete`, `workflow_finished`, plus `eval job starting`). `api_key` and other secret field names are redacted. The web process uses the same choice with `LOG_SINK`, `LOG_DIR`, `LOG_FILE_NAME`, `LOG_FILE_MAX_BYTES`, `LOG_FILE_BACKUP_COUNT`, and `SPLUNK_HEC_*`, and writes `control-plane.log` by default.

## Troubleshooting

**Submit returns 401.** Token mismatch. The web app sends `INTERNAL_SERVICE_TOKEN` (default `dev-token`). This process reads that same name, or `EXEC_INTERNAL_SERVICE_TOKEN` if set. A stale shell export overrides the `.env` file because `from_env` reads `os.getenv` first.

**Evaluation stays on the mock for minutes.** The web process has `MOCK_DEFAULT_SCENARIO` set, usually `success-realistic` (2–10 minutes). Unset it and restart the web app. Confirm the `202` body says `"mode": "runtime"`.

**`GET .../results` is 409.** The job is not in the success status for that family (`completed`, or `ready_for_review` for synthesis). Poll status. `failed` never grows a results body on the public route. Model Matcher failures that still have per-model output are on `GET /admin/jobs/model-matcher/{id}`.

**Job vanished after reload.** Non-terminal jobs are in the job database and resume on startup. If the row is gone, the next web sync gets `404` and fails the Mongo document. See [User flows](./user-flows.md).

**Two workers, duplicate runs.** SQLite claims are not safe across processes. Use one uvicorn process, or Postgres, before you raise the replica count.

**Synthesis drafts ignore the PDF.** `EXEC_SYNTHESIS_MODE` is `mock`. Live mode fetches `download_url`. Mock mode uses placeholder sentences from `original_name`.

**Live trial fails every model with "Model id is not an OpenRouter id".** `inference_id` has no `/`. The catalog id and the provider model id are different fields. The submit body must send the provider id.

**Live trial times out.** Default timeout is 60 seconds per model. Cancel aborts the in-flight `httpx` call by racing `abort_event`. Raised timeout: `OPENROUTER_TIMEOUT_MS`.

**Schema 422 in the UI.** The response is `{"detail": {"error": "schema_violation", "issues": [...]}}`. The web client unwraps `detail.error`. The issues are on `EvaluationBackendError.details`. Read the execution-plane log or `curl` the route while you change contracts.

Related: [Architecture](./architecture.md), [API reference](./api-reference.md), [User flows](./user-flows.md).
