# WiseStackAI at a glance

WiseStackAI helps teams choose and monitor LLMs for a specific application. The model catalog provides published comparisons and ranked candidates. Quick Compare compares responses to a prompt. Benchmarks score selected models against a versioned golden dataset and record the resulting decision.

## Onboarding

```mermaid
flowchart LR
    Project["Create a project"] --> Shortlist["Shortlist models<br/>(org access → project compliance → scenario)"]
    Shortlist --> QC["Optional Quick Compare<br/>on one prompt"]
    Shortlist --> Evaluate["Run a benchmark<br/>(scenario, prompt version, metrics)"]
    QC -- "save as test case" --> Dataset
    QC --> Evaluate
    Dataset["Pick, upload or synthesize a dataset<br/>(task type, criteria, images)"] --> Evaluate
    Evaluate --> Decide["Review scores and criteria checklist,<br/>approve one model per scenario"]
    Decide --> Watch["Optional drift watch"]
    Watch -.-> Evaluate
```

Catalog comparisons, prompt comparisons, and dataset-backed benchmarks answer different questions. See [feature guides](../features/README.md) for access, configuration, schemas, and workflow details.

## Runtime

```mermaid
flowchart LR
    User["Browser"] --> Web["Control Plane · Astro and Svelte"]
    Agent["External client"] -->|REST or MCP| Web
    Web -->|Tenant records and shared catalog| Mongo[("MongoDB")]
    Web -->|Authenticated submit, poll, cancel| Python["Execution Plane · FastAPI"]
    Python -->|Optional benchmark callbacks| Web
    Python -->|Jobs, leases, checkpoints, outbox| Jobs[("Job database")]
    Python -->|Live inference| Models["Model providers"]
    Web -->|Registry refresh| Sources["Catalog sources"]
    Web -->|Billing| Stripe["Stripe"]
```

The two services live in this repository and run as separate processes. Astro owns authentication, authorization, tenant data, and billing. Python owns execution and its own job records. Local development can substitute the TypeScript mock at the HTTP boundary. Follow the [job lifecycle](05-eval-pipeline.md), [benchmark scoring](07-benchmark-scoring.md), [datasets and criteria](08-datasets-and-criteria.md) or the [operations guide](04-infrastructure.md).

## Maintenance

See the [code navigation diagram](code-navigation.md) for where to make a change.
