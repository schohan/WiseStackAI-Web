# WiseStackAI at a glance

WiseStackAI helps teams choose and monitor LLMs for a specific application. The model catalog provides published comparisons and ranked candidates. Model Matcher compares responses to a prompt. Evaluations score selected models against a versioned golden dataset and record the resulting decision.

## Onboarding

```mermaid
flowchart LR
    Workspace["Define a scenario workspace"] --> Shortlist["Shortlist from registry, scores, or collections"]
    Shortlist --> Matcher["Optional Model Matcher prompt comparison"]
    Shortlist --> Evaluate["Run a dataset-backed evaluation"]
    Matcher --> Evaluate
    Dataset["Select, upload, or synthesize a golden dataset"] --> Evaluate
    Evaluate --> Decide["Review results and select a champion"]
    Decide --> Watch["Configure a drift watch"]
    Watch -.-> Evaluate
```

Catalog comparisons, prompt comparisons, and dataset-backed evaluations answer different questions. See [feature guides](../features/README.md) for access, configuration, schemas, and workflow details.

## Runtime

```mermaid
flowchart LR
    User["Browser"] --> Web["Control Plane · Astro and Svelte"]
    Agent["External client"] -->|REST or MCP| Web
    Web -->|Tenant records and shared catalog| Mongo[("MongoDB")]
    Web -->|Authenticated submit, poll, cancel| Python["Execution Plane · FastAPI"]
    Python -->|Optional evaluation callbacks| Web
    Python -->|Jobs, leases, checkpoints, outbox| Jobs[("Job database")]
    Python -->|Live inference| Models["Model providers"]
    Web -->|Registry refresh| Sources["Catalog sources"]
    Web -->|Billing| Stripe["Stripe"]
```

The two services live in this repository and run as separate processes. Astro owns authentication, authorization, tenant data, and billing. Python owns execution and its own job records. Local development can substitute the TypeScript mock at the HTTP boundary. Follow the [job lifecycle](05-eval-pipeline.md) or the [operations guide](04-infrastructure.md).

## Where to make a change

```mermaid
flowchart LR
    UI["Astro pages and Svelte components"] --> Route["Astro API route"]
    Route --> Access["Session or API key, tenant context, permissions"]
    Access --> Service["Feature workflow or platform module"]
    Service --> Repository["Repository and schema"]
    Repository --> Mongo[("MongoDB")]
    Service --> Client["Execution Plane HTTP client"]
    Client --> Contract["Shared contracts"]
    Contract --> Runtime["FastAPI service and local mock"]
```

- Start with `src/pages/app/`, `src/components/`, or `src/pages/api/` for the UI and entry points. See [external agent access](06-external-agent-access.md) for the REST and MCP surface.
- Tenant request checks live in [middleware](../../src/lib/middleware/). Feature logic lives in [features](../../src/lib/features/) and shared platform logic lives in [modules](../../src/lib/modules/).
- For wire changes, check [JSON Schemas](../../contracts/README.md), the TypeScript clients and validators, the [Python service](../../src-api/services/execution-plane/), and the [TypeScript mock](../../mocks/execution-plane/).
