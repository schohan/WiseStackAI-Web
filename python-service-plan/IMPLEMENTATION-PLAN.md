# Python services — withdrawn handoff

This file is not the build plan.

The live plan is [`src-api/IMPLEMENTATION-PLAN.md`](../src-api/IMPLEMENTATION-PLAN.md). The service is `src-api/services/execution-plane/` in this repo. The web app submits jobs over HTTP and polls status. Jobs are stored in the execution-plane database. Production uses Postgres.

## Withdrawn

Do not implement any of the following from the old handoff or from `services/sandbox-runtime/design.md`:

- Sandbox containers, a sandbox image, or a Docker orchestrator
- BullMQ, Redis, or a worker queue on either side
- DeepEval, TruLens, and LangSmith adapters
- Bedrock SDKs

Provider calls use the chat HTTP client in the execution plane (`OpenRouter`, Anthropic `/messages`, OpenAI-compatible `/chat/completions`).

## Still in the live plan

Control-plane callbacks stay. The execution plane will also POST status, trace, and result to the web app:

- `POST /api/internal/evaluations/{runId}/status`
- `POST /api/internal/evaluations/{runId}/trace`
- `POST /api/internal/evaluations/{runId}/result`

Those routes are not built yet. Polling remains the contract until they exist. See the callbacks section of the live plan.
