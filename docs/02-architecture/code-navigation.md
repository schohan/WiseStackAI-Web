# Code navigation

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

- Start with `apps/control-plane/src/pages/app/`, `apps/control-plane/src/components/`, or `apps/control-plane/src/pages/api/` for the UI and entry points. See [external agent access](06-external-agent-access.md) for the REST and MCP surface.
- Tenant request checks live in [middleware](../../apps/control-plane/src/lib/middleware/). Feature logic lives in [features](../../apps/control-plane/src/lib/features/) and shared platform logic lives in [modules](../../apps/control-plane/src/lib/modules/).
- Use [evaluations](../../apps/control-plane/src/lib/features/evaluations/) as the example for organizing a feature. It keeps evaluation UI and integration tests beside its workflows. Astro route files stay in `src/pages/` inside the Control Plane app.
- For wire changes, check [JSON Schemas](../../contracts/README.md), the TypeScript clients and validators, the [Python service](../../apps/execution-plane/), and the [TypeScript mock](../../test/support/execution-plane/).
