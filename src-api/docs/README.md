# Execution plane documentation

Maintainer guide for the Python execution plane in `src-api/services/execution-plane/`.

The web app (`src/`) is the control plane. It owns users, billing, datasets, and MongoDB. This service accepts a job, stores it in its own database, runs it in-process, and answers polls. It does not talk to users and it does not write the application database.

## Read this first

| Document | Use it when you need to |
|----------|-------------------------|
| [Architecture](./architecture.md) | Understand why the service is shaped this way, which module owns which step, and what is still mock |
| [User flows](./user-flows.md) | Trace a product action (run an eval, synthesize goldens, trial models) from the web service into this process |
| [API reference](./api-reference.md) | Look up a route, status code, request field, or response field |
| [Maintaining the service](./maintaining.md) | Run it locally, change a contract, add a scenario, or debug a stuck job |
| [Drift monitoring jobs](./drift-jobs.md) | Configure and execute scheduled re-evals that compare the champion with similar models |

Service-local notes still live under [`services/execution-plane/docs/`](../services/execution-plane/docs/README.md) (testing checklist, phased roadmap). When those pages disagree with this folder, trust this folder and the code. Two known drifts in the older pages: eval jobs do not fall back to `EXEC_DEFAULT_SCENARIO`, and error JSON is wrapped in FastAPI's `detail` object.

## What is running today

| Job family | Submit | Work that actually runs | Terminal success |
|------------|--------|-------------------------|------------------|
| Evaluation | `POST /evals/run` | `EvaluationRuntime`. Mock inference unless `EXEC_INFERENCE_MODE=live`. A request `mock_scenario` still selects the named scenario | `completed` |
| Golden synthesis | `POST /synthesis/run` | `run_live_synthesis` when `EXEC_SYNTHESIS_MODE=live` (fetches documents). Otherwise `run_mock_synthesis` | `ready_for_review` |
| Model Matcher | `POST /model-matcher/run` | Provider chat when the feature flag is on and a key is set and no mock scenario is requested; otherwise the mock runner | `completed` |

Health probes (`GET /healthz`, `GET /readyz`) are unauthenticated. Every other route requires `Authorization: Bearer <INTERNAL_SERVICE_TOKEN>`.

## Code map

```
src-api/services/execution-plane/
├── app/main.py              # app factory, job store, three registries
├── app/config.py            # EXEC_* settings and unprefixed aliases
├── app/auth.py              # Bearer check (hmac.compare_digest)
├── app/api/                 # HTTP handlers
└── app/core/                # validation, runners, scoring, registries
```

Canonical JSON Schemas live in repo-root `contracts/`. The handlers validate with the hand-written models in `app/core/schemas.py`. `scripts/generate-schemas.sh` can emit `schemas_generated.py`, but nothing imports that file.

Web clients:

- `src/lib/modules/evaluation-backend-client/`
- `src/lib/modules/synthesis-backend-client/`
- `src/lib/modules/model-matcher-backend-client/`

The Node stand-in with the same routes is `mocks/execution-plane/`. The web app points at whichever process is listening on `EXECUTION_PLANE_URL` (default `http://localhost:8001`).
