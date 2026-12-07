# API reference

Base URL in local dev: `http://localhost:8001`.

Protected routes require:

```http
Authorization: Bearer <token>
Content-Type: application/json
```

The token is `Settings.internal_service_token` (`EXEC_INTERNAL_SERVICE_TOKEN` or `INTERNAL_SERVICE_TOKEN`, default `dev-token`). Comparison is `hmac.compare_digest`. The scheme must be `Bearer` (case-insensitive). Missing header, wrong scheme, and wrong token are all `401`.

## Error envelope

Handlers raise `HTTPException(detail={...})`. FastAPI serializes that as:

```json
{ "detail": { "error": "unauthorized", "reason": "invalid_token" } }
```

The Node mock in `test/support/execution-plane/` sends the inner object as the whole body (`{ "error": "unauthorized", "reason": "..." }`). The web clients call `executionPlaneError()` in `apps/control-plane/src/lib/modules/execution-plane-client/error-body.ts`, which reads `error`, `contract`, and `issues` from the top level or from `detail`.

`BenchmarkService.syncFromBackend` refunds on `404` when `err.code === "not_found"`. `GoldenSynthesisService.syncJob` fails the job on the same pair. Keep the `detail` wrapper. The clients already unwrap it.

`401` reasons: `missing_authorization`, `invalid_authorization_scheme`, `invalid_token`.

`422` detail:

```json
{
  "detail": {
    "error": "schema_violation",
    "contract": "EvalRunRequest",
    "issues": []
  }
}
```

`issues` is Pydantic's `ValidationError.errors()` list (`type`, `loc`, `msg`, `input`).

## Health

No auth.

### `GET /healthz`

```json
{ "status": "ok", "scenarios": 5 }
```

`scenarios` is `len(list_scenarios())`, the number of named eval mock runners. It is not a count of jobs.

### `GET /readyz`

```json
{ "status": "ok" }
```

Always ok. It does not check OpenRouter or disk.

## Shared job rules

| Rule | Evals | Synthesis | Quick Compare |
|------|-------|-----------|---------------|
| Id on submit | `run_id` (min length 1). Response `job_id` is that string | `job_id` | `job_id` |
| `409` while status is | anything except `completed`, `failed`, `cancelled` | anything except `ready_for_review`, `failed`, `cancelled` | anything except `completed`, `failed`, `cancelled` |
| Results allowed when | `status == "completed"` | `status == "ready_for_review"` | `status == "completed"` |
| Results early | `409` `results_not_ready` | same | same |
| Results missing on a success status | `500` `results_missing` | same | not used; empty `outputs` is `200` with `[]` |
| Unknown id | `404` `not_found` | same | same |

Timestamps are ISO 8601 from `datetime.isoformat()` (UTC, `+00:00`).

## Evals

Router: `app/api/evals.py`. Prefix `/evals`.

### `POST /evals/run`

`202`

Runtime (no `mock_scenario`):

```json
{ "job_id": "674a...", "status": "queued", "mode": "runtime" }
```

Mock:

```json
{ "job_id": "674a...", "status": "queued", "scenario": "success-fast" }
```

Body fields (`EvalSubmitPayload`):

| Field | Required | Constraints |
|-------|----------|-------------|
| `run_id` | yes | non-empty string. Becomes `job_id` |
| `dataset` | yes | object. Runtime reads `samples[]` or `rows[]`. Each record needs string `input`. `expected_output` / `expectedOutput` optional. Rows also accept `prompt` or `question` as input and `answer` as expected output |
| `agent_config` | yes | `organization_id`, `model_id`, `provider_id` non-empty. `inference_settings` optional object. Extra keys allowed |
| `eval_config` | no | `matching_mode`: `ordered`, `flexible`, or `dag`. `timeout_seconds` integer ≥ 1. `max_retries` integer ≥ 0. `metrics` string list. `metadata` object. Extra keys allowed. `metadata.mock_scenario` selects a mock runner |
| `model_ids` | yes | non-empty list of non-empty strings |
| `runs_per_sample` | no | default `1`. Non-integers and values `< 1` are coerced to `1` (not a 422) |
| `models` | no | list of `{ model_id, display_name, provider_id, pricing?, latency_p50_ms? }`. Used for mock cost and latency labels |

`eval_config.timeout_seconds` and `max_retries` are accepted and not enforced by the runtime.

Unknown `mock_scenario` is `400`:

```json
{ "detail": { "error": "unknown_scenario", "scenario": "nope" } }
```

Invalid JSON is `400` `{ "detail": { "error": "invalid_json" } }`.

Duplicate active id is `409` `{ "detail": { "error": "job_already_active", "job_id": "..." } }`.

Minimal runtime body:

```json
{
  "run_id": "run_1",
  "dataset": {
    "samples": [{ "input": "What is 2+2?", "expected_output": "4" }]
  },
  "agent_config": {
    "organization_id": "org_1",
    "model_id": "model_a",
    "provider_id": "openai"
  },
  "model_ids": ["model_a"]
}
```

### `GET /evals/{job_id}/status`

`200`

```json
{
  "job_id": "run_1",
  "status": "running",
  "progress": 0.42,
  "message": "evaluating 2/4 units",
  "started_at": "2026-10-06T16:00:00+00:00",
  "completed_at": null,
  "error_message": null
}
```

`status`: `queued`, `running`, `completed`, `failed`, `cancelled`.

`trace_event_count` is added only when the job already has trace events. Runtime jobs get them at completion, not during `running`.

### `GET /evals/{job_id}/results`

`200` only when `completed`.

```json
{
  "job_id": "run_1",
  "status": "completed",
  "summary": {
    "model_results": [
      { "model_id": "model_a", "scores": { "tool_accuracy": 0.91 }, "rank": 1 }
    ]
  },
  "results": [
    {
      "model_id": "model_a",
      "sample_index": 0,
      "run_index": 0,
      "input": "What is 2+2?",
      "expected_output": "4",
      "actual_output": "[Mock response from model_a] 4",
      "scores": { "tool_accuracy": 1.0 },
      "metadata": { "latency_ms": 12.0, "token_count": 8.0, "cost": 0.000021 }
    }
  ]
}
```

`metadata` values are floats. `rank` is 1-based after sorting by composite score, highest first. When `expected_output` was tool-call JSON, the stored `expected_output` is that JSON re-serialized by `BenchmarkEngine.serialize_expected_output`.

### `POST /evals/{job_id}/cancel`

`200`

```json
{ "job_id": "run_1", "cancelled": true }
```

`cancelled` is true whenever the id exists, even if the job already finished. Status becomes `cancelled` only if the runner observes the abort. No request body.

### `GET /evals/{job_id}/trace`

`200`

```json
{
  "job_id": "run_1",
  "events": [
    {
      "run_id": "run_1",
      "event_type": "agent_message",
      "timestamp": "2026-10-06T16:00:01.000000+00:00",
      "step_id": "0:model_a:0:message",
      "parent_step_id": null,
      "payload": { "text": "..." }
    }
  ]
}
```

`event_type`: `tool_call`, `tool_result`, `agent_message`, `error`, `state_update`. The runtime writes the first three. `step_id` shape is `{sample}:{model_id}:{run_index}:message` or `...:tool:{n}` and `...:tool:{n}:result`.

## Synthesis

Router: `app/api/synthesis.py`. Prefix `/synthesis`. Contract names: `GoldenSynthesisRequest`.

### `POST /synthesis/run`

`202` `{ "job_id": "syn_1", "status": "queued" }`. No `scenario` field.

| Field | Required | Constraints |
|-------|----------|-------------|
| `job_id` | yes | non-empty |
| `organization_id` | yes | non-empty |
| `mode` | yes | `from_contexts`, `from_documents`, `from_images` or `draft_criteria` |
| `provider` | yes | non-empty string. Not used to select code |
| `contexts` | no | list of list of strings. Used when `mode` is `from_contexts` |
| `documents` | no | `{ document_id, original_name, mime_type?, download_url }` all required strings except `mime_type`. Not downloaded |
| `options` | no | `max_goldens_per_context` default 2, integer 1–20. `include_expected_output` default true. `source_files` optional string list. `draft_criteria` mode: `criteria_description` (1–2000 chars) and optional `task_label`; the result's `draft_criteria` holds the criteria and no cases |

The schema does not require `contexts` or `documents` to be non-empty. An empty run is accepted and then fails inside the runner.

### `GET /synthesis/{job_id}/status`

`200`. Same timestamp fields as evals.

`status`: `queued`, `parsing`, `generating`, `ready_for_review`, `failed`, `cancelled`.

`progress` is about `0.1` while parsing, `0.4` while generating, `1.0` when ready or failed for lack of input.

### `GET /synthesis/{job_id}/results`

`200` when `ready_for_review`.

```json
{
  "job_id": "syn_1",
  "status": "ready_for_review",
  "draft_samples": [
    {
      "input": "What can you tell me about: Water freezes...? (golden 1)",
      "expected_output": "Based on the provided context, here is answer 1 about Water freezes....",
      "context": ["Water freezes at 0 degrees Celsius."],
      "source_file": "context-1"
    }
  ]
}
```

A `draft_criteria` job returns `"draft_samples": []` and `"draft_criteria": ["Cites at least two sources", ...]` (3–10 items).


`source_file` is `options.source_files[i]`, else `documents[i].original_name`, else `context-{i+1}`.

### `POST /synthesis/{job_id}/cancel`

`200` `{ "job_id", "cancelled" }`. If the job exists, status is set to `cancelled` immediately, even if it was `ready_for_review`.

## Quick Compare

Router: `app/api/quick_compare.py`. Prefix `/quick-compare`. Routes are registered with `add_api_route` rather than decorators. Behavior matches the other families.

### `POST /quick-compare/run`

`202`

```json
{ "job_id": "trial_1", "status": "queued", "scenario": "openrouter" }
```

`scenario` is the explicit mock name, or `openrouter` for a live run, or `settings.default_scenario` for the implicit mock.

| Field | Required | Constraints |
|-------|----------|-------------|
| `job_id` | yes | non-empty |
| `organization_id` | yes | non-empty |
| `prompt` | yes | non-empty |
| `context` | no | string. Live path sends it as the system message when non-blank |
| `models` | yes | at least one `{ inference_id, display_name?, provider_slug? }`. `inference_id` non-empty. Extra keys forbidden |
| `metadata` | no | object. `metadata.mock_scenario` forces the mock runner |

Live gating is in [Architecture](./architecture.md). A live model id must contain `/` and must not start with `__id/`.

### `GET /quick-compare/{job_id}/status`

`200`. Fields match eval status: `job_id`, `status`, `progress`, `message`, `started_at`, `completed_at`, `error_message`.

`status`: `queued`, `running`, `completed`, `failed`, `cancelled`.

### `GET /quick-compare/{job_id}/results`

`200` only when `completed`. `outputs` omit null fields (`exclude_none=True`).

```json
{
  "job_id": "trial_1",
  "status": "completed",
  "outputs": [
    {
      "inference_id": "openai/gpt-4o-mini",
      "text": "...",
      "latency_ms": 840.0,
      "token_count": 120
    },
    {
      "inference_id": "anthropic/claude-3.5-haiku",
      "error": "Request timed out"
    }
  ],
  "error_message": "1 of 2 models failed"
}
```

`error_message` is present on the results body only when the registry entry has one (partial failure). A clean success omits it. A job with status `failed` (every model failed, or mock `fail-run`) returns `409`, not this body.

Per-output fields: `inference_id` required; `text`, `latency_ms`, `token_count` (≥ 0), `error` optional.

### `POST /quick-compare/{job_id}/cancel`

Same response as synthesis cancel, and the same immediate `cancelled` write when the job exists.

## Admin

Router: `app/api/admin.py`. Prefix `/admin`. Bearer required. Lists are newest `started_at` first.

### `GET /admin/overview`

```json
{
  "eval_jobs_total": 2,
  "eval_jobs_active": 1,
  "synthesis_jobs_total": 0,
  "synthesis_jobs_active": 0,
  "quick_compare_jobs_total": 1,
  "quick_compare_jobs_active": 0,
  "scenarios": ["runtime", "success-fast"]
}
```

`scenarios` here is distinct `scenario_name` values on eval jobs currently in memory (`runtime` is the label stored for `BenchmarkRuntime`). It is not the health catalog.

Active counts: eval and Quick Compare use `queued` and `running`. Synthesis uses `queued`, `parsing`, and `generating`.

### `GET /admin/jobs/evals`

`200` `{ "jobs": [summary...], "total": N }`.

Eval summary fields: `job_id`, `status`, `progress`, `message`, `scenario_name`, `organization_id`, `started_at`, `completed_at`, `error_message`, `trace_event_count`, `has_results`, `result_count`.

### `GET /admin/jobs/evals/{job_id}`

Summary plus `payload` (full submit model), `summary` and `results_preview` (first 5 rows) and `results_total` when results exist, `trace_preview` (first 20) and `trace_total`.

### `GET /admin/jobs/synthesis`

Summary fields: `job_id`, `status`, `progress`, `message`, `organization_id`, `mode`, `started_at`, `completed_at`, `error_message`, `draft_sample_count`.

### `GET /admin/jobs/synthesis/{job_id}`

Summary plus `payload`, and `draft_samples_preview` (first 5) with `draft_samples_total` when drafts exist.

### `GET /admin/jobs/quick-compare`

Summary fields: `job_id`, `status`, `progress`, `message`, `organization_id`, `scenario_name`, `started_at`, `completed_at`, `error_message`, `model_count`, `has_results`, `result_count`.

### `GET /admin/jobs/quick-compare/{job_id}`

Summary plus `payload` (`exclude_none`) and `outputs_preview` (first 5) with `outputs_total`. Failed live jobs still show outputs here.

## Contract files

| Schema | Used by |
|--------|---------|
| `contracts/eval-run-request.schema.json` | eval submit base fields |
| `contracts/benchmark-result.schema.json` | result row shape the web expects |
| `contracts/execution-status-update.schema.json` | status vocabulary |
| `contracts/trace-event.schema.json` | trace events |
| `contracts/golden-synthesis-request.schema.json` | synthesis submit |
| `contracts/golden-synthesis-status.schema.json` | synthesis status |
| `contracts/golden-synthesis-result.schema.json` | draft samples |
| `contracts/quick-compare-run-request.schema.json` | matcher submit |
| `contracts/quick-compare-run-status.schema.json` | matcher status |
| `contracts/quick-compare-run-result.schema.json` | matcher outputs |

Web mirrors: `apps/control-plane/src/lib/modules/cross-service-contracts/`.

`app/contracts/schemas.py` contains the runtime validators. `scripts/generate-schemas.sh` writes reference bindings to `app/contracts/schemas_generated/`. Update the hand-written validators alongside any JSON Schema changes.

Related: [User flows](./user-flows.md), [Architecture](./architecture.md), [Maintaining the service](./maintaining.md).
