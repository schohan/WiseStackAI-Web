# API Reference

All protected routes require:

```http
Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}
Content-Type: application/json
```

Invalid or missing auth returns **401** with `{ "error": "unauthorized", "reason": "…" }`.

## Health probes

### `GET /healthz`

No auth. Liveness check.

**Response 200**

```json
{
  "status": "ok",
  "scenarios": 5
}
```

### `GET /readyz`

No auth. Readiness check. Phase 0 always returns ok; Phase 3+ will fail when Docker is unreachable.

**Response 200**

```json
{ "status": "ok" }
```

---

## Eval jobs

Base path: `/evals`

### `POST /evals/run`

Submit an evaluation job. Returns immediately; work runs in a background asyncio task.

**Request body** — Validates against `contracts/eval-run-request.schema.json` plus extended fields used by the web stack:

| Field | Required | Notes |
|-------|----------|-------|
| `run_id` | yes | Becomes `job_id` in responses |
| `dataset` | yes | Object with `samples[]` |
| `agent_config` | yes | `organization_id`, `model_id`, `provider_id` |
| `eval_config` | no | Metrics, matching mode, `metadata.mock_scenario` |
| `model_ids` | yes | List of models to evaluate |
| `runs_per_sample` | no | Default `1` |
| `models` | no | Display names, pricing, latency metadata |

**Mock scenarios** (`eval_config.metadata.mock_scenario`):

| Scenario | Behavior |
|----------|----------|
| `success-fast` | Completes in ~150ms |
| `success-realistic` | Random 2–10 minute duration |
| `success-slow` | ~3s duration |
| `fail-run` | Fails with `mock_execution_failed` |
| `cancel-while-running` | Long-running; supports cancel |

Default scenario when omitted: `EXEC_DEFAULT_SCENARIO` (default `success-realistic`).

**Response 202**

```json
{
  "job_id": "job_abc",
  "status": "queued",
  "scenario": "success-fast"
}
```

**Errors**

| Status | Condition |
|--------|-----------|
| 400 | Invalid JSON, unknown scenario |
| 401 | Missing/invalid bearer |
| 409 | Job already active for same `run_id` |
| 422 | Schema violation |

### `GET /evals/{job_id}/status`

**Response 200**

```json
{
  "job_id": "job_abc",
  "status": "running",
  "progress": 0.42,
  "message": "evaluating (42%)",
  "started_at": "2026-06-20T12:00:00+00:00",
  "completed_at": null,
  "error_message": null
}
```

Status values: `queued` | `running` | `completed` | `failed` | `cancelled`

**404** — Unknown `job_id`

### `GET /evals/{job_id}/results`

Available only when `status === "completed"`.

**Response 200**

```json
{
  "job_id": "job_abc",
  "status": "completed",
  "summary": {
    "model_results": [
      { "model_id": "model_a", "scores": { "accuracy": 0.91 }, "rank": 1 }
    ]
  },
  "results": [
    {
      "model_id": "model_a",
      "sample_index": 0,
      "run_index": 0,
      "input": "…",
      "expected_output": "…",
      "actual_output": "…",
      "scores": { "accuracy": 0.91 },
      "metadata": { "latency_ms": 210, "token_count": 12, "cost": 0.0001 }
    }
  ]
}
```

**409** — Job not completed (`results_not_ready`)

### `POST /evals/{job_id}/cancel`

Best-effort cancel. Sets abort event and cancels the asyncio task.

**Response 200**

```json
{ "job_id": "job_abc", "cancelled": true }
```

### `GET /evals/{job_id}/trace`

Returns buffered trace events for runtime jobs (Phase 1+).

**Response 200**

```json
{
  "job_id": "job_abc",
  "events": [
    {
      "run_id": "job_abc",
      "event_type": "agent_message",
      "timestamp": "2026-06-20T12:00:00+00:00",
      "payload": { "text": "…" }
    }
  ]
}
```

---

## Synthesis jobs

Base path: `/synthesis`

Contracts: `contracts/golden-synthesis-*.schema.json`

### `POST /synthesis/run`

**Request body**

| Field | Required | Notes |
|-------|----------|-------|
| `job_id` | yes | Unique job identifier |
| `organization_id` | yes | Owning org |
| `mode` | yes | `from_contexts` or `from_documents` |
| `provider` | yes | e.g. `deepeval` |
| `contexts` | if `from_contexts` | List of context string arrays |
| `documents` | if `from_documents` | Document refs with `download_url` |
| `options` | no | `max_goldens_per_context`, `include_expected_output` |

**Response 202**

```json
{ "job_id": "syn_123", "status": "queued" }
```

### `GET /synthesis/{job_id}/status`

Status values: `queued` | `parsing` | `generating` | `ready_for_review` | `failed` | `cancelled`

### `GET /synthesis/{job_id}/results`

Available when `status === "ready_for_review"`.

**Response 200**

```json
{
  "job_id": "syn_123",
  "status": "ready_for_review",
  "draft_samples": [
    {
      "input": "What can you tell me about: Water freezes…?",
      "expected_output": "Based on the provided context…",
      "context": ["Water freezes at 0 degrees Celsius.", "…"],
      "source_file": "context-1"
    }
  ]
}
```

### `POST /synthesis/{job_id}/cancel`

Same shape as eval cancel.

---

## Model Matcher jobs

Base path: `/model-matcher`

### `POST /model-matcher/run`

Submit a Model Matcher job. Body: `ModelMatcherRunRequest` (`contracts/model-matcher-run-request.schema.json`). **202** `{ job_id, status: "queued", scenario }`.

Live OpenRouter chat runs when `FEATURE_OPENROUTER_MODEL_MATCHER` is on, `OPENROUTER_API_KEY` is set, and `metadata.mock_scenario` is omitted. Otherwise the mock runner is used (`partial-fail` / `all-fail` / `fail-run` / default scenario).

### `GET /model-matcher/{job_id}/status`

`{ job_id, status, progress?, message?, started_at?, completed_at?, error_message? }`.

### `GET /model-matcher/{job_id}/results`

Per-model `outputs` when `status === completed`. Mixed failures include `error_message` (e.g. `"1 of 2 models failed"`). **409** if not ready.

### `POST /model-matcher/{job_id}/cancel`

Best-effort cancel.

### `GET /admin/jobs/model-matcher`

In-memory Model Matcher job list for Platform Ops. `GET /admin/overview` reports `model_matcher_jobs_total` and `model_matcher_jobs_active`.

---

## Contract sync

Canonical schemas live at repo root:

```
contracts/
├── eval-run-request.schema.json
├── evaluation-result.schema.json
├── execution-status-update.schema.json
├── golden-synthesis-request.schema.json
├── golden-synthesis-result.schema.json
├── golden-synthesis-status.schema.json
├── model-matcher-run-request.schema.json
├── model-matcher-run-status.schema.json
├── model-matcher-run-result.schema.json
└── …
```

Web-side Zod mirrors: `apps/control-plane/src/lib/modules/cross-service-contracts/`

Regenerate Pydantic (when enabled):

```bash
bash scripts/generate-schemas.sh
bash scripts/check-schemas-regen.sh   # CI drift check
```
