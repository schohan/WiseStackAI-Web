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

- Start with `apps/control-plane/src/pages/app/`, `apps/control-plane/src/components/`, or `apps/control-plane/src/pages/api/` for the UI and entry points. See [external agent access](06-external-agent-access.md) for the REST and MCP surface.
- Tenant request checks live in [middleware](../../apps/control-plane/src/lib/middleware/). Feature logic lives in [features](../../apps/control-plane/src/lib/features/) and shared platform logic lives in [modules](../../apps/control-plane/src/lib/modules/).
- Use [benchmarks](../../apps/control-plane/src/lib/features/benchmarks/) as the example for organizing a feature. It keeps benchmark UI and integration tests beside its workflows. Astro route files stay in `src/pages/` inside the Control Plane app.
- Background work: the [job queue and worker](../../apps/control-plane/src/lib/modules/job-queue/), the process entry point [runtime/main.ts](../../apps/control-plane/src/runtime/main.ts), and provider calls in [inference](../../apps/control-plane/src/lib/modules/inference/).
