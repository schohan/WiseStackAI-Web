# Module: Golden Dataset — Implementation Status

## Overview

The Golden Dataset module manages upload, versioning, and validation of domain-specific test data (golden datasets) used for model benchmarks. Each dataset belongs to one project (`projectId` required) in one org. All five core API operations (list, create, get, update, delete) plus version creation and version sample retrieval are implemented. Tier limits (datasets per org, storage size) are enforced. Audit logging covers create, update, and delete. Samples are stored inline in MongoDB (`goldenDatasetVersions` collection) rather than in external file storage (S3/local FS) as originally specified.

## Implementation Status: Implemented (with design deviations)

## Implemented Capabilities

- **List datasets** — `GET /api/orgs/:orgId/datasets` returns datasets filterable by `teamId` or `projectId`; supports `?teamId=` and `?projectId=` query params
- **Create dataset** — `POST` with `name`, `teamId`, `format` (json|csv), `samples` array; optional `projectId`, `description`; validates format, enforces tier limits (dataset count, storage), name uniqueness within team, audit logs
- **Get dataset** — `GET /api/orgs/:orgId/datasets/:datasetId` returns single dataset with version history
- **Update dataset** — `PUT` with `name` and/or `description`; validates name uniqueness within team, audits
- **Delete dataset** — `DELETE` blocks if dataset is referenced by active benchmarks (`DatasetInUseError`); otherwise deletes dataset and all version documents, audits
- **Create version** — `POST /api/orgs/:orgId/datasets/:datasetId/versions` with `format` and `samples`; increments version, enforces storage limit, audits
- **Get version samples** — `GET /api/orgs/:orgId/datasets/:datasetId/versions?version=N` returns paginated samples for a specific version; supports `skip` and `limit` query params
- **Sample format** — JSON and CSV supported; typed samples (`kind`, `input`, `expected`), optional case files and an optional per-case `rubric` (criteria, one per line)
- **Task settings** — `taskType` (9 types in `dataset-task-types.ts`), `fieldSchema` (field extraction), `criteria: string[]` (≤25, each ≤300 chars; required for `rubric_score` on research and custom datasets), `hasImages` (limits benchmarks to vision-capable models). Set through `PUT` and the intake/settings UI; criteria can be drafted by a `draft_criteria` synthesis job
- **Format validation** — `parseJsonSamples` and `parseCsvSamples` validate structure; `DatasetFormatError` on invalid data
- **Name uniqueness** — Enforced within team via `findByNameInTeam`
- **Tier limits** — `TIER_DATASET_LIMITS`: Free 0, Team 5, Platform 25, Enterprise unlimited; `TIER_DATASET_STORAGE_LIMITS`: Free 0, Team 100MB, Platform 1GB, Enterprise 10GB
- **Document structure** — `goldenDatasets`: `_id`, `organizationId`, `teamId`, `projectId`, `name`, `description`, `currentVersion`, `versions` (array of `DatasetVersionRef`), `format`, `status`, `createdBy`, `createdAt`, `updatedAt`; `goldenDatasetVersions`: full version documents with embedded samples
- **Permissions** — `dataset.create`, `dataset.read`, `dataset.update`, `dataset.delete` enforced on all routes
- **Audit logging** — `dataset.create`, `dataset.update`, `dataset.delete` logged via AuditLogRepository
- **Benchmark integration** — Delete blocks when benchmarks reference the dataset; benchmark service validates dataset and version exist before creating benchmark
- **Golden synthesis commit** — `GoldenSynthesisService.commitJob` creates a dataset through this module; samples may include `context`, `sourceFile`, and `synthesisMetadata`

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/orgs/:orgId/datasets` | Yes | dataset.read | List datasets (optional ?teamId, ?projectId) |
| POST | `/api/orgs/:orgId/datasets` | Yes | dataset.create | Create dataset (name, teamId, format, samples) |
| GET | `/api/orgs/:orgId/datasets/:datasetId` | Yes | dataset.read | Get dataset details with version history |
| PUT | `/api/orgs/:orgId/datasets/:datasetId` | Yes | dataset.update | Update dataset metadata (name, description) |
| DELETE | `/api/orgs/:orgId/datasets/:datasetId` | Yes | dataset.delete | Delete dataset (if not in use by benchmarks) |
| GET | `/api/orgs/:orgId/datasets/:datasetId/versions?version=N` | Yes | dataset.read | Get paginated samples for version N |
| POST | `/api/orgs/:orgId/datasets/:datasetId/versions` | Yes | dataset.update | Create new version with samples |

## Code Structure

| File | Purpose |
|------|---------|
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.ts` | `GoldenDatasetDocument`, `GoldenDatasetVersionDocument`, `GoldenDatasetSample`, `CreateDatasetInput`, `UpdateDatasetInput`, `DatasetVersionRef`, `TIER_DATASET_LIMITS`, `TIER_DATASET_STORAGE_LIMITS`, error classes |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/golden-dataset.repository.ts` | `findByTeam`, `findByProject`, `findAll`, `findById`, `findByNameInTeam`, `create`, `update`, `delete`, `countByOrg`, `totalStorageMb`, `pushVersion`, `createVersion`, `getVersion`, `getVersionByNumber`, `getVersionSamples`, `deleteVersionsByDataset` |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/golden-dataset.service.ts` | `createDataset`, `getDataset`, `listDatasets`, `getVersionSamples`, `createVersion`, `updateDataset`, `deleteDataset`, `parseSamples` (static); tier limit checks, audit logging |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/[datasetId]/index.ts` | GET detail, PUT update, DELETE |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/[datasetId]/versions.ts` | GET version samples (query param `version`), POST new version |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|------|
| **AI/ML Engineer Flow 3.1: Upload and Manage Golden Datasets** | Supported | Create dataset with name, description, upload samples (JSON/CSV); version dataset via POST versions; validation, summary (metadata), team availability |
| **AI/ML Engineer Flow 3.2: Run Custom Benchmark** | Supported | Benchmarks reference `datasetId` and `datasetVersion`; benchmark service validates dataset and version exist; dataset picker can use list/get APIs |
| **UC-1.6: Upload and Manage Golden Datasets** | Supported | Create, version, validate format, display summary (row count, metadata), team availability; synthesis and sample-catalog are additional intake paths |
| **UC-1.12: Golden synthesis** | Supported | See [`golden-synthesis/implementation-status.md`](../golden-synthesis/implementation-status.md) |
| **UC-1.7: Run Custom Benchmark Against Golden Dataset** | Supported | Dataset and version selection; benchmark module consumes golden datasets |
| **AI/ML Engineer Flow 6.5: Switch Team Context** | Supported | List/get filter by teamId or projectId; datasets scoped to team/project |

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|-----------------|-----|
| **File Storage (S3/local FS)** | Samples stored inline in MongoDB `goldenDatasetVersions` collection | Design: "Stores actual dataset files. Scoped to orgId/teamId/projectId." Implementation uses embedded documents. No S3/local FS integration. |
| **Version document shape** | Design: `version`, `rowCount`, `fileRef`, `fileSizeBytes`, `uploadedBy`, `uploadedAt` | Implementation: `version`, `samples`, `metadata` (sampleCount, avgInputLength, avgOutputLength), `storageSizeMb`, `status`, `createdBy`, `createdAt`. No `fileRef`; samples embedded. |
| **GET `/datasets/:datasetId/versions/:version`** | Design: Get specific version's metadata and download URL | Implementation: `GET /datasets/:datasetId/versions?version=N` returns paginated samples inline. No separate version metadata endpoint; no download URL. |
| **GET `/datasets/:datasetId/download`** | Design: Pre-signed URL for downloading dataset file | Implementation: Not implemented. No download route. Samples retrieved via versions endpoint. |
| **Collections** | Design: Single `goldenDatasets` with file references | Implementation: `goldenDatasets` (metadata + version refs) and `goldenDatasetVersions` (full version docs with samples). Two collections. |
| **Billing module** | Design: "Checks tier limits on dataset count and storage size" | Implementation: Tier limits enforced via `organizations.plan` and `TIER_*` constants in schema; no direct BillingService/BillingRepository call. Uses org plan from DB. |
| **Large dataset / batch upload** | Design: "Large dataset → upload in batches or via API" | Implementation: Single POST with samples array; no explicit batch/streaming API. Pagination only for reading (getVersionSamples). |

## Integration Points

- **Organization module** — `resolveTenantContext` validates org exists; `organizations.plan` used for tier limits
- **Team module** — Datasets scoped by `teamId`; list supports `?teamId=`
- **Project module** — Datasets optionally scoped by `projectId`; list supports `?projectId=`; project stats include `datasetCount`
- **Benchmark module** — `benchmarks.datasetId`, `benchmarks.datasetVersion`; delete blocks when benchmarks reference dataset; benchmark service validates dataset/version before create
- **Audit module** — `GoldenDatasetService` uses `AuditLogRepository` and `createAuditEntry` for `dataset.create`, `dataset.update`, `dataset.delete`
- **Golden synthesis module** — Commit creates a dataset; source documents may be linked to `datasetId` after commit
- **RBAC** — `dataset.create`, `dataset.read`, `dataset.update`, `dataset.delete` in `rbac.schema.ts`; `requirePermission` used on all routes

## Enhancement Context

- **File storage integration** — Add S3/local FS for large datasets; store `fileRef` in version docs; implement `GET /datasets/:datasetId/download` with pre-signed URLs.
- **Version metadata endpoint** — Design specifies `GET /datasets/:datasetId/versions/:version` for metadata and download URL; current `GET .../versions?version=N` returns samples. Consider adding a dedicated metadata endpoint or aligning path structure.
- **Batch upload API** — For large datasets, support chunked/streaming upload or batch append to avoid single large payload.
- **Archived status** — Schema has `status: "active" | "archived"`; repository filters by `status: "active"`. No archive/restore API; datasets are active or deleted.
- **Unique index** — Name uniqueness enforced in application code via `findByNameInTeam`. Consider compound unique index `(teamId, name)` where `status: "active"` for DB-level enforcement.
