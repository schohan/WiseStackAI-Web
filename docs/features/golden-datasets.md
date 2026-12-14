# Feature: Golden datasets

## Purpose

Stores versioned golden datasets so benchmarks and synthesis have a durable input. Each dataset belongs to one
project and has a task type (what is tested), optional criteria (what a good answer does) and an includes-images
flag. Diagrams: [Datasets, task types and criteria](../02-architecture/08-datasets-and-criteria.md).

Non-goals:

- Generating cases from documents is [golden synthesis](golden-synthesis.md); its commit writes through this feature.
- Running the eval is [benchmarks](benchmarks.md).

Samples are stored inline in MongoDB (`goldenDatasetVersions`). Only case files and synthesis source documents go
through the shared file-storage module.

## Workflows

### Create a dataset

Trigger: `POST datasets` (`dataset.create`) with a project, name, format (`json | csv`) and samples; or
`POST datasets/from-sample` to copy a built-in sample (`sample-catalog/`); or a synthesis commit.

1. Check project access (`requireProjectAccess`).
2. Names are unique within a project (`findByNameInProject`).
3. Check the dataset count limit (`maxGoldenDatasets` from `effectiveOrgLimits`) and the storage limit. Storage over
   the plan allowance is charged in credits (`tryChargeStorageOverage`); if credits run out the write is refused
   with `DatasetStorageLimitError`. Example slices have their own small allowance.
4. Parse and validate samples (`DatasetFormatError` on bad data), store version 1, and audit `dataset.create`.

### New version, labels, task settings

- `POST datasets/[datasetId]/versions` (`dataset.update`) stores a new immutable version and moves
  `currentVersion`. Older versions stay readable for benchmarks that used them.
- `GET datasets/[datasetId]/versions?version=N` (`dataset.read`) returns paginated samples (`skip`, `limit`).
- `PATCH datasets/[datasetId]/cases/[caseId]` (`dataset.update`) labels one case (`labelCase`).
- `PUT datasets/[datasetId]` (`dataset.update`) updates name, description and task settings:
  - `taskType`: one of the types in `lib/dataset-task-types.ts`.
  - `fieldSchema` for field extraction.
  - `criteria`: normalized by `normalizeCriteria` (markers stripped, duplicates dropped, at most 25, each at most
    300 characters). A research or custom dataset needs at least one criterion before a benchmark scores
    `rubric_score`.
  - `hasImages`: with it, or any case with files, benchmarks only offer vision-capable models.
- `GET datasets/[datasetId]/suggested-metrics` (`dataset.read`) suggests metrics from the task type and cases
  (`dataset-metrics.ts`).

### Case files

Trigger: `POST datasets/files` (`dataset.create`, multipart, size capped by file storage). `CaseFileService`
(`lib/features/golden-datasets/workflows/case-files/case-files.ts`) stores the bytes in file storage and a record in
`datasetSourceDocuments`. Cases reference files by id; `GET datasets/files/[fileId]` (`dataset.read`) streams one
back to the uploader, or to a member who can see a project that uses the file (a dataset case, Quick Compare or
image synthesis job; `case-file-access.ts`). Anyone else gets 404, so files in a private project stay private. Benchmarks send case files to the model (`lib/features/benchmarks/workflows/runtime/case-files.ts`).

### PII scan

- `GET datasets/[datasetId]/pii` (`dataset.read`) returns the scan of the current (or given) version.
- `POST datasets/[datasetId]/pii` (`dataset.update`) with `action`: `mask` or `exclude` (each writes a new
  version), or `acknowledge` with a justification.
- `GET/PUT datasets/pii-policy` (`org.manage` to change) holds `requireCleanScan`. When on, benchmarks refuse a
  dataset with open findings before charging, and synthesis refuses pasted contexts with personal data.

### Delete

`DELETE datasets/[datasetId]` (`dataset.delete`) fails with `DatasetInUseError` if any benchmark references the
dataset. Otherwise it removes the dataset and all its versions and audits `dataset.delete`.

## Access

| Check | Routes | Enforced by |
| --- | --- | --- |
| `dataset.read` | list, detail, versions GET, suggested-metrics, pii GET, files GET | `requirePermission` in `pages/api/orgs/[orgId]/datasets/` |
| `dataset.create` | create, from-sample, files POST, documents, generation-credits | same |
| `dataset.update` | PUT, versions POST, cases PATCH, pii POST | same |
| `dataset.delete` | DELETE | same |
| `org.manage` | pii-policy PUT | `pages/api/orgs/[orgId]/datasets/pii-policy.ts` |
| Project access | every route with a `projectId` or `datasetId` | `requireProjectAccess`; `requireDatasetAccess` in `lib/features/golden-datasets/workflows/datasets/dataset-access.ts` (another project's members get 404) |

`GET datasets/generation-credits` shows the balance and the most one generation may spend, without other billing
detail. `POST datasets/documents` uploads a synthesis source document.

## Data

| Collection | Access | Holds |
| --- | --- | --- |
| `goldenDatasets` | write | Metadata, `projectId`, `currentVersion`, version refs, task settings |
| `goldenDatasetVersions` | write | Immutable version: samples (input, expected, optional `rubric`, case file ids), metadata, PII scan, size |
| `datasetSourceDocuments` | write | Case files and synthesis source documents (bytes in file storage) |
| `organizations` | read/write `settings.governance.pii` | PII policy; plan for storage limit |
| `billingAccounts`, `benchmarks` | read | Limits and credits; in-use check on delete |

## Config and flags

No dataset env var or flag. Count limits come from `effectiveOrgLimits`
(`lib/features/billing/workflows/accounts/org-limits.ts`); storage limits from `TIER_DATASET_STORAGE_LIMITS` in
`golden-dataset.schema.ts`. File size comes from the file-storage module (`lib/modules/file-storage/`).

## Operations

- No schedule and nothing to cancel. A synthesis job is cancelled through golden synthesis.
- Failures: over-limit count or storage rejects the write; a failed parse creates no version.
- Runbook: [datasets and drafting](../runbooks/07-datasets-and-drafting.md).

## Code map

| Path | Role |
| --- | --- |
| `lib/features/golden-datasets/workflows/datasets/golden-dataset.service.ts` | Create, version, label, PII actions, delete, limits |
| `lib/features/golden-datasets/workflows/datasets/golden-dataset.repository.ts` | Persistence |
| `lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.ts` | Collections, shapes, errors |
| `lib/features/golden-datasets/workflows/datasets/pii-scan.ts`, `pii-policy.ts` | PII scan and org policy |
| `lib/features/golden-datasets/workflows/datasets/dataset-access.ts` | Project-scoped access checks |
| `lib/features/golden-datasets/workflows/datasets/sample-catalog/` | Built-in sample datasets |
| `lib/features/golden-datasets/workflows/case-files/case-files.ts` | Case file upload and read |
| `lib/features/golden-datasets/workflows/case-files/case-file-access.ts` | Who may see a case file |
| `lib/dataset-task-types.ts` | Task types and criteria helpers |
| `components/datasets/` | Task settings, criteria editor, pickers |
| `pages/api/orgs/[orgId]/datasets/` | Routes |

## Not built

- File-based dataset storage with a download URL (`fileRef`, `GET .../download`) and a version metadata route.
- Chunked or streaming upload for large datasets.
- Archive and restore (the schema has `status: "archived"`, but no route sets it).
