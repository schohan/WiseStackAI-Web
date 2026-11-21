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

- Start with `src/pages/app/`, `src/components/`, or `src/pages/api/` for the UI and entry points. See [external agent access](06-external-agent-access.md) for the REST and MCP surface.
- Tenant request checks live in [middleware](../../src/lib/middleware/). Feature logic lives in [features](../../src/lib/features/) and shared platform logic lives in [modules](../../src/lib/modules/).
- For wire changes, check [JSON Schemas](../../contracts/README.md), the TypeScript clients and validators, the [Python service](../../src-api/services/execution-plane/), and the [TypeScript mock](../../mocks/execution-plane/).
