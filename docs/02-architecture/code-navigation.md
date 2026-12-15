# Code navigation

```mermaid
flowchart LR
    UI["Astro pages and Svelte components"] --> Route["Astro API route"]
    Route --> Access["Session or API key, tenant context, permissions"]
    Access --> Service["Feature workflow or platform module"]
    Service --> Repository["Repository and schema"]
    Repository --> Mongo[("MongoDB")]
    Service --> Queue["Job queue"]
    Queue --> Worker["Worker: job handler"]
    Worker --> Providers["Model providers"]
```

- Start with `src/pages/app/`, `src/components/`, or `src/pages/api/` for the UI and entry points. See [external agent access](06-external-agent-access.md) for the REST and MCP surface.
- Tenant request checks live in [middleware](../../src/lib/middleware/). Feature logic lives in [features](../../src/lib/features/) and shared platform logic lives in [modules](../../src/lib/modules/).
- Use [benchmarks](../../src/lib/features/benchmarks/) as the example for organizing a feature. It keeps benchmark UI and integration tests beside its workflows. Astro route files stay in `src/pages/` inside the Control Plane app.
- Background work: the [job queue and worker](../../src/lib/modules/job-queue/), the process entry point [runtime/main.ts](../../src/runtime/main.ts), and provider calls in [inference](../../src/lib/modules/inference/).
