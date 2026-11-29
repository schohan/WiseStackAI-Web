# Module: Model Registry — Implementation Status

## Overview

The Model Registry module manages the global catalog of AI models across providers, including pricing, benchmarks, compliance metadata, and deployment options. The registry is global (not org-scoped). Read access is available to all authenticated users; write operations (add, update, deprecate) are restricted to superadmin. The module provides browse, search, filter, detail, and compare capabilities for models, plus provider listing.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **List/search/filter models (paginated)** — `GET /api/models` with query params: `provider`, `capability`, `minContext`, `maxPriceInput`, `maxPriceOutput`, `hipaa`, `gdpr`, `soc2`, `benchmark`, `status`, `search`, `sort`, `order`, `limit`, `offset`. Returns `{ models, total, limit, offset }` with `ModelWithProvider` (model + inline provider).
- **Get model detail** — `GET /api/models/:modelId` returns single model with provider info; 404 on invalid/unknown ID.
- **Compare models (2–10)** — `GET /api/models/compare?ids=id1,id2,...` returns raw model documents with provider info; validates 2–10 IDs.
- **List providers** — `GET /api/providers` returns active providers sorted by name.
- **Create model (superadmin)** — `POST /api/admin/models` with full `CreateModelInput`; validates provider exists; audits `model.create`.
- **Update model (superadmin)** — `PUT /api/admin/models/:modelId` with partial `UpdateModelInput`; audits `model.update`.
- **Deprecate model (superadmin)** — `DELETE /api/admin/models/:modelId` sets `status: "deprecated"` and `deprecatedAt`; audits `model.deprecate`.
- **Document structures** — `ProviderDocument` and `ModelDocument` match design: provider has `regions`, `dataProcessingLocations`, `complianceCertifications`, `termsUrl`, `status`; model has `capabilities`, `contextWindow`, `pricing`, `benchmarks`, `deploymentOptions`, `compliance`, `status`, `dataQuality`, `releasedAt`, `deprecatedAt`.
- **Search** — Integrated into `GET /api/models` via `search` query param; regex on `displayName` and `identifier` (case-insensitive).
- **Provider filter by slug** — `provider` param accepts provider slug; service resolves to `providerId` via `findProviderBySlug`.
- **Audit integration** — Model create, update, deprecate logged via `AuditLogRepository` with `organizationId: null` (global resource).
- **Auth** — All routes require `requireAuth`; admin routes additionally require `requireSuperadmin`.

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/models` | Yes | — | List/search/filter models (paginated); search via `search` param |
| GET | `/api/models/:modelId` | Yes | — | Get model detail with provider |
| GET | `/api/models/compare` | Yes | — | Compare 2–10 models (raw model data) |
| GET | `/api/providers` | Yes | — | List active providers |
| POST | `/api/admin/models` | Yes | superadmin | Create model |
| PUT | `/api/admin/models/:modelId` | Yes | superadmin | Update model metadata |
| DELETE | `/api/admin/models/:modelId` | Yes | superadmin | Deprecate model (soft delete) |

## Code Structure

| File | Purpose |
|------|---------|
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/model-registry.schema.ts` | `ProviderDocument`, `ModelDocument`, `ModelWithProvider`, `ModelFilters`, `PaginatedModels`, `CreateModelInput`, `UpdateModelInput`, `ModelPricing`, `ModelCompliance`, `ModelLeaderboardScores`, `ModelLatency`, `ModelNotFoundError`, `ProviderNotFoundError` |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/model-registry.repository.ts` | `findModels`, `findModelById`, `findModelsByIds`, `findProviders`, `findProviderById`, `findProviderBySlug`, `findProvidersByIds`, `createModel`, `updateModel`, `deprecateModel` |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/model-registry.service.ts` | `browseModels`, `getModelDetail`, `compareModels`, `listProviders`, `createModel`, `updateModel`, `deprecateModel`; `attachProviders` helper; audit logging |
| `apps/control-plane/src/pages/api/models/index.ts` | GET list/search/filter models |
| `apps/control-plane/src/pages/api/models/[modelId].ts` | GET model detail |
| `apps/control-plane/src/pages/api/models/compare.ts` | GET compare 2–10 models |
| `apps/control-plane/src/pages/api/providers/index.ts` | GET list providers |
| `apps/control-plane/src/pages/api/admin/models/index.ts` | POST create model |
| `apps/control-plane/src/pages/api/admin/models/[modelId].ts` | PUT update, DELETE deprecate |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|------|
| **SYS-4: Seed Global Model Registry** | Supported | Data structures and CRUD exist; seed script responsibility is separate from module |
| **UC-0.2: Manage the Global Model Registry** | Supported | Create, update, deprecate via admin routes; audit logged |
| **UC-1.2: Browse and Filter the Model Registry** | Supported | List with filters (provider, capability, context, price, compliance, benchmark, status, search); sort and paginate |
| **UC-1.4: Run Multi-Dimensional Model Analysis** | Partially supported | `GET /api/models/compare` returns raw models; structured multi-dimensional comparison (performance, cost, compliance, latency) is in Analysis module at `POST /api/orgs/:orgId/analysis/compare` |
| **AI/ML Engineer Flow 1.1: Browse and Filter the Model Registry** | Supported | Filter bar, sort, browse, model profile via list + detail endpoints |
| **AI/ML Engineer Flow 2.2: Run Multi-Dimensional Model Analysis** | Partially supported | Model registry compare provides raw data; full dimension view (charts, cost projections) via Analysis module |

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|----------------|-----|
| **POST /api/models** | POST at `/api/admin/models` | Admin write operations use `/api/admin/*` path instead of `/api/models` with superadmin check |
| **PUT /api/models/:modelId** | PUT at `/api/admin/models/:modelId` | Same path difference |
| **DELETE /api/models/:modelId** | DELETE at `/api/admin/models/:modelId` | Same path difference |
| **GET /api/providers/:providerId** | Not implemented | No provider detail endpoint; design: "Get provider details with their models" |
| **POST /api/providers** | Not implemented | No provider create endpoint |
| **PUT /api/providers/:providerId** | Not implemented | No provider update endpoint |
| **GET /api/models/search** | Search integrated into GET /api/models | Design specifies separate search endpoint; implementation uses `search` query param on list |
| **Compare across all dimensions** | `GET /api/models/compare` returns raw models | Design: "Compare 2–10 models across all dimensions." Implementation returns raw model documents; structured dimensions (performance, cost, compliance, latency) live in Analysis module (`POST /api/orgs/:orgId/analysis/compare`) |
| **model.browse / model.manage permission checks** | Routes use `requireAuth` and `requireSuperadmin` | No explicit `requirePermission("model.browse")` on read routes; no `requirePermission("model.manage")` on write routes. Superadmin check suffices for writes; read routes allow any authenticated user |
| **Background Worker (Registry Refresher)** | Not implemented | Design dependency: "Scheduled job that scrapes provider pricing pages and benchmark sources" |
| **Drift module notification** | Not implemented | Design: "Registry changes trigger drift detection for all active presets that reference affected models" |
| **Unique constraint: model identifier + providerId** | No enforcement in repository | Design invariant; no unique index or pre-create check |
| **Unique constraint: provider slug** | No enforcement in repository | Design invariant; no unique index or pre-create check |
| **Provider document: termsUrl** | Schema has `termsUrl` | Present in schema; provider CRUD not implemented |

## Integration Points

- **Audit module** — `ModelRegistryService` uses `AuditLogRepository` and `createAuditEntry` for `model.create`, `model.update`, `model.deprecate`; `organizationId: null` for global resources
- **Auth middleware** — `requireAuth` on all routes; `requireSuperadmin` on admin routes
- **Analysis module** — `POST /api/orgs/:orgId/analysis/compare` uses model registry data (via `AnalysisService`) to produce structured `ComparisonResult` with performance, cost, compliance, latency dimensions
- **Presets module** — Presets reference models by ID; registry provides model metadata for matching
- **RBAC** — `model.browse` and `model.manage` exist in `rbac.schema.ts`; model registry routes do not call `requirePermission` (rely on auth + superadmin)

## Enhancement Context

- **Provider CRUD** — Add `providers/[providerId].ts` for GET detail, PUT update; add POST to `providers/index.ts` for create. Repository already has `findProviderById`, `findProviderBySlug`, `findProvidersByIds`; would need `createProvider`, `updateProvider`.
- **Unified admin path** — Consider aligning with design: POST/PUT/DELETE at `/api/models` and `/api/models/:modelId` with superadmin check, or document `/api/admin/*` as intentional separation.
- **Explicit permission checks** — Add `requirePermission(db, userId, orgId, "model.browse")` on read routes (orgId can be null for global resources; middleware may need to support global permission checks).
- **Registry Refresher** — Implement scheduled job to refresh pricing and benchmarks from external sources; flag `dataQuality` for review.
- **Drift notification** — On model update/deprecate, notify Drift module to re-run detection for presets referencing the model.
- **Unique indexes** — Add compound unique index `(providerId, identifier)` on `stagedModels`; unique index on `providers.slug`.
- **Full-text search** — Design mentions "Full-text search across model names, capabilities, providers." Current search is regex on `displayName` and `identifier` only; capabilities and provider name not included. Consider MongoDB text index or Atlas Search for richer search.
