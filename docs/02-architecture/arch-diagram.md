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
    User["Browser"] --> Web["Web · Astro and Svelte"]
    Agent["External client"] -->|REST, MCP or A2A| Web
    Web -->|Tenant records, catalog, queued jobs| Mongo[("MongoDB")]
    Worker["Worker · same image, ROLE=worker"] -->|Claims jobs, records results| Mongo
    Worker -->|Live inference| Models["Model providers"]
    Worker -->|Registry refresh| Sources["Catalog sources"]
    Web -->|Uploads| Bucket[("S3-compatible bucket")]
    Worker -->|Reads uploads| Bucket
    Scheduler["Scheduler · main.mjs maintenance"] -->|Drift scans, retention, due refreshes| Mongo
    Web -->|Billing| Stripe["Stripe"]
```

One TypeScript application runs as web and worker processes from the same image. The web process owns authentication, authorization, tenant data and billing, and queues jobs in MongoDB. Any number of web replicas can run behind the gateway, because everything they share (sessions, rate limits, live updates, cancel) lives in MongoDB. Workers claim those jobs, call the model providers and record results on the same records. Follow the [job lifecycle](05-eval-pipeline.md), [benchmark scoring](07-benchmark-scoring.md), [datasets and criteria](08-datasets-and-criteria.md) or the [operations guide](04-infrastructure.md).

## Maintenance

See the [code navigation diagram](code-navigation.md) for where to make a change.
