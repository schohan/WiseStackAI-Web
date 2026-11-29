# Execution plane documentation

Maintainer guide for the Python execution plane in `apps/execution-plane/`.

The [Control Plane](../../control-plane/README.md) owns users, billing, and datasets. This service accepts jobs, stores them in a dedicated MongoDB database, runs them in-process, and answers status polls.

## Read this first

| Document | Use it when you need to |
|----------|-------------------------|
| [Architecture](./architecture.md) | Understand why the service is shaped this way, which module owns which step, and what is still mock |
| [User flows](./user-flows.md) | Trace a product action (run an eval, synthesize goldens, trial models) from the web service into this process |
| [API reference](./api-reference.md) | Look up a route, status code, request field, or response field |
| [Maintaining the service](./maintaining.md) | Run it locally, change a contract, add a scenario, or debug a stuck job |
| [Drift monitoring jobs](./drift-jobs.md) | Configure and execute scheduled re-evals that compare the approved model with similar models |

- Use [Testing](testing.md) to check parity with the TypeScript mock and [the runbook](runbook.md) for deployments and incident response.
- [Historical design and rollout notes](archive/) record earlier approaches.

## What is running today

| Job family | Submit | Work that actually runs | Terminal success |
|------------|--------|-------------------------|------------------|
| Benchmark | `POST /evals/run` | `BenchmarkRuntime` with the configured inference adapter. The local env example uses mock inference. A request `mock_scenario` selects the named scenario | `completed` |
| Golden synthesis | `POST /synthesis/run` | `run_live_synthesis` when `EXEC_SYNTHESIS_MODE=live` (fetches documents). Otherwise `run_mock_synthesis` | `ready_for_review` |
| Quick Compare | `POST /quick-compare/run` | Provider chat when the feature flag is on and a key is set and no mock scenario is requested; otherwise the mock runner | `completed` |

Health probes (`GET /healthz`, `GET /readyz`) are unauthenticated. Every other route requires `Authorization: Bearer <INTERNAL_SERVICE_TOKEN>`.

## Code map

```
apps/execution-plane/
├── app/main.py              # app factory, job store, three registries
├── app/config.py            # EXEC_* settings and unprefixed aliases
├── app/auth.py              # Bearer check (hmac.compare_digest)
├── app/api/                 # HTTP handlers
├── app/jobs/                # Job families, launch, storage, and secret handling
├── app/providers/           # Inference and provider HTTP clients
├── app/callbacks/           # Callback delivery to the Control Plane
├── app/contracts/           # Pydantic bindings
└── app/observability/       # Logging and workflow context
```

Canonical JSON Schemas live in repo-root `contracts/`. The handlers validate with the hand-written models in `app/contracts/schemas.py`. The optional generator writes reference bindings to `app/contracts/schemas_generated/`.

Web clients:

- `apps/control-plane/src/lib/modules/benchmark-backend-client/`
- `apps/control-plane/src/lib/modules/synthesis-backend-client/`
- `apps/control-plane/src/lib/modules/quick-compare-backend-client/`

The Node stand-in with the same routes is `test/support/execution-plane/`. The web app points at whichever process is listening on `EXECUTION_PLANE_URL` (default `http://localhost:8001`).
