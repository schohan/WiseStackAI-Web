# Execution Plane mock

Standalone HTTP service that mimics the **evaluation job API** (submit, status, results) so the web app can develop async evaluations without the production Python backend.

> Lives outside `src/` on purpose. The Astro app **must not** import from this folder; use `EVALUATION_BACKEND_URL` at runtime.

## Run

From the repo root:

```bash
pnpm mock:bg

# alongside the web app
pnpm dev:full
```

## Configuration (env)

| Variable | Default | Purpose |
| --- | --- | --- |
| `MOCK_EXECUTION_PLANE_PORT` | `8001` | Listen port. |
| `MOCK_EXECUTION_PLANE_HOST` | `0.0.0.0` | Bind address. |
| `INTERNAL_SERVICE_TOKEN` | `dev-token` | Bearer for mutating routes. |
| `MOCK_DEFAULT_SCENARIO` | `success-realistic` | Default when `eval_config.metadata.mock_scenario` / trial `metadata.mock_scenario` is omitted. Set to `success-fast` for sub-second runs in tests. |
| `MOCK_LOG_LEVEL` | `info` | Log level. |
| `FEATURE_OPENROUTER_MODEL_MATCHER` | off | When `true`/`1` **and** `OPENROUTER_API_KEY` is set, trial jobs without `mock_scenario` call OpenRouter chat. |
| `OPENROUTER_API_KEY` | — | Required for live trial inference (EP process, not only Astro). |
| `OPENROUTER_CHAT_URL` | `https://openrouter.ai/api/v1/chat/completions` | Chat completions endpoint. |

Control Plane uses `EVALUATION_BACKEND_URL` (falls back to `EXECUTION_PLANE_URL`, then `http://localhost:8001`).

## HTTP API

Mutating routes require `Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/healthz` | Liveness. |
| `GET` | `/readyz` | Readiness. No auth. `200` `{ status: "ok" }` while the process is serving. |
| `POST` | `/evals/run` | Submit job. Body: `EvalRunRequest` fields + `model_ids[]`, `runs_per_sample`, optional `models[]` metadata. **202** `{ job_id, status: "queued" }`. |
| `GET` | `/evals/:jobId/status` | `{ job_id, status, progress?, message?, started_at?, completed_at? }`. |
| `GET` | `/evals/:jobId/trace` | `{ job_id, events }`. Mock scenarios return an empty `events` list. **404** if the job is unknown. |
| `GET` | `/evals/:jobId/results` | Full `summary` + per-sample `results` when `status === "completed"`; **409** if not ready. |
| `POST` | `/evals/:jobId/cancel` | Best-effort cancel. |
| `POST` | `/model-matcher/run` | Submit a Model Trial job. Body: `ModelMatcherRunRequest`. **202** `{ job_id, status: "queued" }`. |
| `GET` | `/trials/:jobId/status` | Trial status + progress. |
| `GET` | `/trials/:jobId/results` | Per-model `outputs` when completed. |
| `POST` | `/trials/:jobId/cancel` | Best-effort cancel. |
| `GET` | `/admin/jobs/model-matcher` | In-memory trial jobs (ops). |

Live vs mock: explicit `metadata.mock_scenario` always uses the mock runner. Otherwise, if `FEATURE_OPENROUTER_MODEL_MATCHER` and `OPENROUTER_API_KEY` are set, the job calls OpenRouter. Per-model errors complete the job when at least one model returns text; all-fail marks the job `failed`.

`job_id` matches the evaluation Mongo `_id` string from the Control Plane.

## Scenarios

| Name | Behavior |
| --- | --- |
| `success-realistic` | **Default.** Random 2–10 minute run with periodic progress updates, then completed with generated results. |
| `success-fast` | ~150ms, then completed — for automated tests and quick iteration. |
| `success-slow` | ~3s with progress updates. |
| `fail-run` | Fails after brief running phase. |
| `partial-fail` | First model succeeds; remaining models get `outputs[].error`. Job `completed`. |
| `all-fail` | Every model errors. Job `failed`. |
| `cancel-while-running` | Long run; cancel aborts to `cancelled`. |

Override: `eval_config.metadata.mock_scenario` in the submit body.

## Programmatic use (Vitest)

This example is relative to the mock package.

```ts
import { startMockForTest } from "./src/test-harness";

const mock = await startMockForTest({ scenario: "success-fast" });
try {
  await fetch(`${mock.url}/evals/run`, { method: "POST", ... });
} finally {
  await mock.stop();
}
```
