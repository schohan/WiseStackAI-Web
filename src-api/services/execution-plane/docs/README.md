# Execution Plane Documentation

The maintainer guide for flows, the HTTP API, and architecture lives in [`src-api/docs/`](../../../docs/README.md). Prefer that set when these pages disagree with the code. This folder keeps the testing checklist and the phase notes.

The Python execution plane is a FastAPI service that runs evaluation jobs, golden-dataset synthesis, and Model Matcher trials on behalf of the web control plane. It is a drop-in replacement for `mocks/execution-plane/` on the same HTTP paths. Success JSON matches. Error JSON from this process is wrapped in FastAPI's `detail` object; the Node mock sends a flat body.

## Document index

| Document | Audience | Contents |
|----------|----------|----------|
| [Architecture](./architecture.md) | Engineers onboarding to the service | System context, request flow, module map, design constraints |
| [API Reference](./api-reference.md) | Integrators and web developers | Routes, auth, request/response shapes, error codes |
| [Testing](./testing.md) | Contributors | How to run tests, parity with the TS mock, coverage map |
| [Phased Roadmap](./phases.md) | Tech leads / PM | Phase 0–6 deliverables, sequencing, verification gates |

## Quick links

- Service README: [`../README.md`](../README.md)
- Monorepo implementation plan: [`../../IMPLEMENTATION-PLAN.md`](../../IMPLEMENTATION-PLAN.md)
- Canonical JSON Schemas: [`../../../../contracts/`](../../../../contracts/)
- TS mock reference: [`../../../../mocks/execution-plane/`](../../../../mocks/execution-plane/)

## Current status

Eval jobs default to the in-process runtime. Inference and synthesis stay on the mock runners until `EXEC_INFERENCE_MODE` and `EXEC_SYNTHESIS_MODE` are `live`. Model Matcher calls the provider when `FEATURE_OPENROUTER_MODEL_MATCHER` is on and a key is set. Jobs are stored in `JobStore`. Details: [`src-api/docs/architecture.md`](../../../docs/architecture.md).
