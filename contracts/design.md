# Cross-service JSON Schemas

The schemas specify JSON payloads on the HTTP boundary between the Astro Control Plane and the FastAPI Execution Plane. Each file has a versioned `$id`.

## Evaluations

- [Eval run request](eval-run-request.schema.json) describes the base payload the Control Plane submits.
- [Execution status update](execution-status-update.schema.json), [trace event](trace-event.schema.json), and [evaluation result](evaluation-result.schema.json) describe updates sent by the Execution Plane.
- [Tool call](tool-call-payload.schema.json) and [tool result](tool-result-payload.schema.json) describe payloads within trace events.

## Golden synthesis

- [Request](golden-synthesis-request.schema.json) describes the synthesis job the Control Plane submits.
- [Status](golden-synthesis-status.schema.json) and [result](golden-synthesis-result.schema.json) describe job progress and draft samples returned by the Execution Plane.

## Model Matcher

- [Run request](model-matcher-run-request.schema.json) describes the model trial the Control Plane submits.
- [Status](model-matcher-run-status.schema.json) and [result](model-matcher-run-result.schema.json) describe job progress and model outputs returned by the Execution Plane.

See the [Execution Plane API reference](../apps/execution-plane/docs/api-reference.md) for routes and runtime behavior, and the [contracts README](README.md) for the update workflow.
