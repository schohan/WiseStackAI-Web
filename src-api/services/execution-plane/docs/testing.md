# Testing

## Running tests

Start a local MongoDB server. Tests create and drop a uniquely named database.
Set `EXEC_TEST_MONGO_URL` to target a separate test server.

From the service directory:

```bash
cd src-api/services/execution-plane
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
pytest -v
```

From the repo root:

```bash
pnpm test:bg:py
```

Lint/format (optional):

```bash
ruff check .
black --check .
```

## Test architecture

Tests use **httpx `ASGITransport`** against the FastAPI app factory—no network socket required. Each test gets a fresh in-memory `JobRegistry`, `SynthesisJobRegistry`, and `ModelMatcherJobRegistry` via the `client` fixture in `tests/conftest.py`.

Auth in tests uses `Bearer test-token`, matching the fixture settings.

## Parity with TS mock

Python tests intentionally mirror `mocks/execution-plane/__tests__/`:

| TS mock test | Python test file | Status |
|--------------|------------------|--------|
| `server.test.ts` — healthz | `test_api_evals.py::test_healthz_without_auth` | ✅ |
| `server.test.ts` — auth 401 | `test_api_evals.py::test_eval_run_rejects_missing_bearer` | ✅ |
| `server.test.ts` — invalid payload 422 | `test_api_evals.py::test_eval_run_rejects_invalid_payload` | ✅ |
| `server.test.ts` — run/status/results | `test_api_evals.py::test_eval_run_status_and_results` | ✅ |
| `server.test.ts` — success-realistic not immediate | `test_api_evals.py::test_eval_success_realistic_not_immediate` | ✅ |
| `server.test.ts` — results 409 | `test_api_evals.py::test_eval_results_not_ready` | ✅ |
| `server.test.ts` — cancel | `test_api_evals.py::test_eval_cancel_in_flight` | ✅ |
| `duration.test.ts` | `test_scenarios.py::test_random_job_duration_ms_within_range` | ✅ |
| `synthesis.test.ts` — run/results | `test_api_synthesis.py::test_synthesis_run_and_results` | ✅ |
| `synthesis.test.ts` — invalid 422 | `test_api_synthesis.py::test_synthesis_rejects_invalid_payload` | ✅ |
| `trials.test.ts` — run/results | `test_api_model_matcher.py::test_model_matcher_run_and_results` | ✅ |
| `trials.test.ts` — fail-run / cancel / admin / 422 | `test_api_model_matcher.py` | ✅ |

Additional Python-only coverage:

| Test | Purpose |
|------|---------|
| `test_api_evals.py::test_readyz_without_auth` | Readiness probe |
| `test_api_evals.py::test_eval_run_rejects_invalid_bearer` | Wrong token → 401 |
| `test_api_evals.py::test_eval_status_not_found` | Unknown job → 404 |
| `test_api_evals.py::test_eval_fail_run_scenario` | `fail-run` mock scenario |
| `test_api_synthesis.py::test_synthesis_from_documents` | `from_documents` mode |
| `test_api_synthesis.py::test_synthesis_cancel_in_flight` | Synthesis cancel |
| `test_api_synthesis.py::test_synthesis_status_not_found` | Unknown job → 404 |
| `test_submit_payload.py` | Contract validation unit tests |
| `test_result_generator.py` | Mock result shape and multi-run logic |
| `test_dataset_normalizer.py` | Dataset shape normalization |
| `test_evaluation_engine.py` | Metric scoring and matching modes |
| `test_inference_client.py` | Deterministic mock inference |
| `test_evaluation_runtime.py` | Runtime orchestration + cancel |
| `test_api_evals.py::test_eval_runtime_multi_model_results` | 5×3 runtime integration |
| `test_api_evals.py::test_eval_runtime_cancel` | Runtime cancel path |
| `test_api_model_matcher.py` | Model Matcher mock + live routing + partial failure |
| `test_openrouter_chat.py` | OpenRouter chat client unit tests |

## Manual smoke test

1. Start Python service: `pnpm bg:py`
2. Set web `.env`: `EXECUTION_PLANE_URL=http://localhost:8001`
3. Run an evaluation workspace flow and a dataset synthesis intake flow in the web UI
4. Confirm jobs complete and results appear

## Future test additions (by phase)

| Phase | Planned tests |
|-------|---------------|
| Callbacks | `test_control_plane_client.py` for status, trace, and result posts |
| After deploy | Smoke against the Docker image with MongoDB |

`tests/test_durable_jobs.py` covers leases, sealed keys, and resume. Provider calls use an injected transport. There is no sandbox suite and no DeepEval suite.
