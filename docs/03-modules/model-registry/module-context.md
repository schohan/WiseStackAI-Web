# Module: Model Registry

## Responsibility

Manages the global catalog of 100+ AI models across 20+ providers, including pricing, benchmarks, compliance metadata, and deployment options. Read by all authenticated users, write by superadmin only. Scenario preset matching and new-model watches read this catalog to find models that map to application scenarios.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/models` | List/search/filter models (paginated) |
| GET | `/api/models/:modelId` | Get detailed model profile |
| POST | `/api/models` | Add a new model (superadmin only) |
| PUT | `/api/models/:modelId` | Update model metadata (superadmin only) |
| DELETE | `/api/models/:modelId` | Deprecate a model (superadmin only, soft delete) |
| GET | `/api/providers` | List all providers |
| GET | `/api/providers/:providerId` | Get provider details with their models |
| POST | `/api/providers` | Add a new provider (superadmin only) |
| PUT | `/api/providers/:providerId` | Update provider metadata (superadmin only) |
| GET | `/api/models/compare` | Compare 2-10 models across all dimensions |
| GET | `/api/models/search` | Full-text search across model names, capabilities, providers |
| GET | `/api/models/scenario-match` | Target: return models matching a scenario preset with optional refinement filters |

## App UI

| Surface | Route | Purpose |
| --- | --- | --- |
| Model Registry | `/app/registry` | Inference catalog grid (`RegistryBrowser`). Save a selection into a collection. |
| Model Collections | `/app/collections` | Named model lists. See [model-collections/module-context.md](../model-collections/module-context.md). |

Legacy `/app/registry?tab=collections` redirects to `/app/collections`.

## Mongo collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `stagedModels` | Read/Write | Staging area for models loaded from external sources (OpenRouter, AA, etc.) |
| `providers` | Read/Write | AI provider metadata |
| `inferenceModels` | Read/Write | Live catalog. `scoring` is written by the [model-scoring](../model-scoring/module-context.md) module |
| `modelCollections` | Org-scoped | Named inference model lists (Model Collections) |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Background Worker (Registry Refresher) | Scheduled job that scrapes provider pricing pages and benchmark sources |
| Audit module | Logs registry modifications |
| Drift module | Notified when registry data changes (triggers drift detection) |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `model.browse` | List, search, filter, and view models (all authenticated users) |
| `model.manage` | Add, update, deprecate models and providers (superadmin only) |

## Invariants

- The model registry is global — not scoped to any organization. All orgs see the same registry.
- Model `identifier` + `providerId` must be unique.
- Provider `slug` must be globally unique.
- Models have a `status`: `active`, `preview`, `deprecated`. Deprecated models are excluded from new presets but remain visible in historical evaluations.
- Pricing data includes `input1kTokens` and `output1kTokens` with currency.
- Benchmark scores include standardized tests: MMLU, HumanEval, and domain-specific benchmarks.
- `dataQuality` field flags incomplete data: `complete`, `partial`, `unverified`.
- Registry changes trigger drift detection for all active presets that reference affected models.
- Newly released active models are evaluated by the drift/new-model watch flow against watched scenario presets.

## Document Structures

### Provider

```
{
  _id, name, slug, apiBaseUrl, authMethod,
  regions: [], dataProcessingLocations: [],
  complianceCertifications: [],
  termsUrl, status,
  createdAt, updatedAt
}
```

### Model

```
{
  _id, providerId, identifier, displayName,
  capabilities: [],
  contextWindow,
  pricing: { input1kTokens, output1kTokens, currency },
  benchmarks: { mmlu, humanEval, ... },
  deploymentOptions: [],
  compliance: { hipaa, gdpr, soc2, dataResidency: [] },
  status: "active" | "preview" | "deprecated",
  dataQuality: "complete" | "partial" | "unverified",
  releasedAt, deprecatedAt,
  createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/model-registry.schema.ts` | Interfaces for Provider and Model documents |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/model-registry.repository.ts` | Data access for models and providers collections |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/model-registry.service.ts` | Search, filtering, comparison, deprecation logic |
| `apps/control-plane/src/pages/api/models/index.ts` | GET list/search, POST create |
| `apps/control-plane/src/pages/api/models/[modelId].ts` | GET detail, PUT update, DELETE deprecate |
| `apps/control-plane/src/pages/api/providers/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/providers/[providerId].ts` | GET detail, PUT update |
| `apps/control-plane/src/pages/api/models/compare.ts` | GET multi-model comparison |

## System Use Cases

- **SYS-4:** Seed Global Model Registry
- **UC-0.2:** Manage the Global Model Registry
- **UC-1.2:** Scenario-Based Model Discovery and Registry Browsing
- **UC-1.4:** Run Multi-Dimensional Model Analysis
