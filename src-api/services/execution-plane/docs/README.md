# Execution Plane Documentation

The Python execution plane is a FastAPI service that runs evaluation jobs and golden-dataset synthesis on behalf of the web control plane. It is designed as a **drop-in replacement** for `mocks/execution-plane/` on the same HTTP surface.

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

**Phase 0 (mock API parity)** and **Phase 1 (real eval runtime with mock inference)** are complete. Golden synthesis (Phase 2), sandbox (Phase 3), and real provider inference (Phase 4) are next.
