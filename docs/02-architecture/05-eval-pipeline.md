# Execution Plane job lifecycle

The Astro Control Plane submits jobs over HTTP to the FastAPI service in [apps/execution-plane](../../apps/execution-plane/). The [shared contracts](../../contracts/README.md) describe cross-service payloads. Internal requests use the shared `INTERNAL_SERVICE_TOKEN` as a bearer token.

## Benchmarks

How each case is scored, how judge metrics (including `rubric_score`) work, and how models are ranked and recommended: [07-benchmark-scoring.md](07-benchmark-scoring.md). This section covers transport only.

Creating a benchmark and starting it are separate requests. The start route is `POST /api/orgs/:orgId/benchmarks/:benchmarkId/run`. It returns `202` and the Control Plane `runId` when accepted. The Execution Plane uses that same run ID as its job ID.

```mermaid
sequenceDiagram
    actor Member
    participant Web as Astro Control Plane
    participant Mongo as MongoDB
    participant EP as Python Execution Plane
    participant Jobs as Job database
    Member->>Web: Start a saved benchmark
    Web->>Mongo: Check run inputs and reserve credits
    Web->>EP: POST /evals/run
    EP->>Jobs: Persist job
    EP-->>Web: Accept the job
    Web->>Mongo: Record queued status
    Web-->>Member: 202 and Control Plane runId
    par Polling
        Member->>Web: GET benchmark detail
        Web->>EP: GET job status and results as needed
        Web->>Mongo: Reconcile progress and results
    and Optional benchmark callbacks
        EP->>Jobs: Persist progress and callback work
        EP->>Web: POST status, trace, or result
        Web->>Mongo: Apply callback to run
    end
```

Callbacks use `/api/internal/benchmarks/:runId/{status,trace,result}` when Python has a Control Plane URL configured. Polling can reconcile a benchmark when callbacks are unavailable. The Control Plane owns benchmark status, results, and credit accounting. See the [benchmark workflow](../features/benchmarks/workflows/runs/spec.md) for API and code entry points.

## Synthesis and Quick Compare

- Golden synthesis submits to `POST /synthesis/run`, then reads `/synthesis/:jobId/status` and `/results`. A successful job reaches `ready_for_review`. Committing the draft creates a golden dataset in the Control Plane. See [golden synthesis](../features/golden-synthesis/README.md).
- Quick Compare submits to `POST /quick-compare/run` and reads the backend job's status and results. It compares responses to a prompt and optional context. See the [matcher workflow](../features/quick-compare/workflows/quick-compare/spec.md).

Python persists jobs and resumes eligible work using leases and checkpoints. For deployment, readiness, and stuck jobs, see [operations](04-infrastructure.md).
