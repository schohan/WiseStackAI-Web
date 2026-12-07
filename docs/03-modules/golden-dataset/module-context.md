# Module: Golden Dataset

## Responsibility

Manages upload, versioning, and validation of domain-specific test data (golden datasets) used for model benchmarks. A dataset may originate from file upload, sample-catalog copy, or **golden synthesis** (see [`golden-synthesis/module-context.md`](../golden-synthesis/module-context.md)).

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/datasets` | List golden datasets (filterable by team/project) |
| POST | `/api/orgs/:orgId/datasets` | Create a new golden dataset (metadata + file upload) |
| GET | `/api/orgs/:orgId/datasets/:datasetId` | Get dataset details and version history |
| PUT | `/api/orgs/:orgId/datasets/:datasetId` | Update dataset metadata |
| DELETE | `/api/orgs/:orgId/datasets/:datasetId` | Delete a dataset (if not referenced by benchmarks) |
| POST | `/api/orgs/:orgId/datasets/:datasetId/versions` | Upload a new version of the dataset |
| GET | `/api/orgs/:orgId/datasets/:datasetId/versions/:version` | Get a specific version's metadata and download URL |
| GET | `/api/orgs/:orgId/datasets/:datasetId/download` | Get a pre-signed URL for downloading the dataset file |
| POST | `/api/orgs/:orgId/datasets/from-sample` | Copy a sample-catalog dataset into the org |
| POST | `/api/orgs/:orgId/datasets/documents` | Upload a source document for golden synthesis |
| POST | `/api/orgs/:orgId/datasets/synthesis-jobs` | Start golden synthesis (see golden-synthesis module) |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `goldenDatasets` | Read/Write | Dataset metadata, version history, file references |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| File Storage (S3/local FS) | Stores actual dataset files. Scoped to `orgId/teamId/projectId`. |
| Organization module | Validates orgId |
| Billing module | Checks tier limits on dataset count and storage size |
| Audit module | Logs dataset CRUD operations |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `dataset.create` | Upload a new dataset |
| `dataset.read` | View dataset details and download |
| `dataset.update` | Update metadata, upload new version |
| `dataset.delete` | Delete a dataset |

## Invariants

- Each dataset belongs to one project (`projectId` required) in one org. Any benchmark in that project can use it.
- Datasets are versioned. Each upload creates a new immutable version — old versions are preserved.
- Dataset files are stored in file storage, referenced by `fileRef` in the document.
- File storage paths are scoped: `{organizationId}/{teamId}/{projectId}/{datasetId}/{version}`.
- Datasets referenced by completed benchmarks cannot be deleted (preserves reproducibility).
- Dataset count and storage size are enforced by tier limits (Free: 0, Team: 5/100MB, Platform: 25/1GB, Enterprise: unlimited/10GB+).
- Upload validates format and displays summary (row count, input/output statistics).
- Each dataset row contains an input, an expected output (ground truth) where the task has one, and optionally its own `rubric` criteria. Dataset-wide settings: `taskType`, `fieldSchema`, `criteria`, `hasImages` (see [datasets, task types and criteria](../../02-architecture/08-datasets-and-criteria.md)).

## Document Structure

```
{
  _id, organizationId, teamId, projectId,
  name, description,
  currentVersion: number,
  versions: [{
    version: number,
    rowCount: number,
    fileRef: string,
    fileSizeBytes: number,
    uploadedBy: string,
    uploadedAt: Date
  }],
  status: "active" | "archived",
  createdBy,
  createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/golden-dataset/golden-dataset.schema.ts` | Interfaces for GoldenDataset document and version shape |
| `apps/control-plane/src/lib/modules/golden-dataset/golden-dataset.repository.ts` | Data access for goldenDatasets collection |
| `apps/control-plane/src/lib/modules/golden-dataset/golden-dataset.service.ts` | Upload handling, versioning, validation, storage orchestration |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/[datasetId]/index.ts` | GET detail, PUT update, DELETE |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/[datasetId]/versions.ts` | POST new version |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/[datasetId]/download.ts` | GET pre-signed download URL |

## Application Use Cases

- **UC-1.6:** Upload and Manage Golden Datasets
- **UC-1.12:** Golden synthesis from documents or contexts
- **UC-1.7:** Run Custom Benchmark Against Golden Dataset
