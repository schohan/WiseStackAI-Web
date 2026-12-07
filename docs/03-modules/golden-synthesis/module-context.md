# Module: Golden Synthesis

## Responsibility

Turns source text (uploaded documents or pasted context groups) into draft golden-dataset rows, then commits reviewed rows as a versioned golden dataset. Control Plane owns tenancy, credits, persistence, and review; Execution Plane generates drafts.

## Public API

### Tenant (org-scoped)

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/orgs/:orgId/datasets/documents` | Upload a source document (multipart `file`, optional `teamId`). Returns `documentId`. |
| POST | `/api/orgs/:orgId/datasets/synthesis-jobs` | Start a job (`mode`, `name`, `scope`, `contexts` or `documentIds`, `options`). Returns `jobId`, `status`, `creditsEstimated`. |
| GET | `/api/orgs/:orgId/datasets/synthesis-jobs/:jobId` | Sync status from Execution Plane; return job + `draftSamples`. |
| DELETE | `/api/orgs/:orgId/datasets/synthesis-jobs/:jobId` | Cancel job on both planes. |
| POST | `/api/orgs/:orgId/datasets/synthesis-jobs/:jobId/commit` | Body: `samples` array. Deduct credits; create dataset; mark `committed`. |

### Superadmin (Platform Ops)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/ops/synthesis-jobs` | Cross-tenant list (`organizationId`, `status`, `limit`, `offset`) |
| GET | `/api/admin/ops/synthesis-jobs/:jobId` | Control-plane record + execution-plane sidecar |
| POST | `/api/admin/ops/synthesis-jobs/:jobId?action=cancel` | Cancel on execution plane |
| GET | `/api/admin/ops/execution-plane/synthesis/:jobId` | Execution Plane job detail |

## Execution Plane contract

Browser never calls these. Control Plane uses `SynthesisBackendClient` (`INTERNAL_SERVICE_TOKEN`).

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/synthesis/run` | 202; body `GoldenSynthesisRequest` |
| GET | `/synthesis/{job_id}/status` | `GoldenSynthesisStatus` |
| GET | `/synthesis/{job_id}/results` | `GoldenSynthesisResult` when `ready_for_review` |
| POST | `/synthesis/{job_id}/cancel` | Cooperative cancel |

Schemas: `contracts/golden-synthesis-request.schema.json`, `golden-synthesis-status.schema.json`, `golden-synthesis-result.schema.json`.

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `goldenSynthesisJobs` | Read/Write | Job metadata, options, draft samples, credits, status |
| `datasetSourceDocuments` | Read/Write | Uploaded source files (storage key, mime, size) |
| `goldenDatasets` / `goldenDatasetVersions` | Write on commit | Created via Golden Dataset module |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Golden Dataset module | `createDataset` on commit |
| Billing module | `estimateSynthesisCredits`; `deductCredits(..., "golden_synthesis")` on commit |
| File storage | Store source documents; signed URLs for `from_documents` |
| Audit module | `dataset.document.uploaded`, `dataset.synthesis.started`, `.committed`, `.cancelled` |
| Execution Plane | Generate drafts (DeepEval adapter or mock) |
| Features | `features.goldenSynthesis` (`FEATURE_GOLDEN_SYNTHESIS`) |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `dataset.create` | Upload document, start job, commit, cancel |
| `dataset.read` | Poll job status |
| `superadmin` role | Platform Ops list/detail/cancel |

## Invariants

- Jobs are scoped to `organizationId` (optional `teamId`). Tenant routes never read another org's jobs.
- Modes: `from_contexts` (at least one context group), `from_documents` (at least one document), `from_images` (document images of a field extraction dataset), or `draft_criteria` (`criteriaDescription` of 10–2000 characters; costs nothing and cannot be committed).
- Provider today: `deepeval` only.
- Options: `maxGoldensPerContext` 1–20 (default 2), `includeExpectedOutput` default true, `singleTurn` always true.
- Allowed uploads: `.pdf`, `.txt`, `.md`, `.docx` (and matching MIME types).
- Status sequence: `queued` → `parsing` → `generating` → `ready_for_review` → `committed`. Terminal also: `failed`, `cancelled`.
- Commit requires `ready_for_review` and at least one sample. Credits deducted only on commit.
- Feature off: `SynthesisJobInvalidStateError` / HTTP 403 `FEATURE_DISABLED`.
- MongoDB owns drafts and committed datasets. Python persists execution state in its job database.

## Document structure (`goldenSynthesisJobs`)

```
{
  _id, organizationId, teamId, createdBy,
  status, provider, mode, options,
  contexts?, documentIds?,
  draftSamples[], progress, errorMessage?,
  creditsEstimated, creditsCharged,
  datasetName?, datasetDescription?, datasetScope?,
  benchmarkId?, projectId?,
  resultDatasetId?, executionJobId?,
  createdAt, updatedAt, completedAt?
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema.ts` | Job/document types, defaults, upload allow-list |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service.ts` | Create, sync, commit, cancel, backend payload |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis-job.repository.ts` | Job persistence |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/dataset-source-document.repository.ts` | Source document persistence |
| `apps/control-plane/src/lib/modules/synthesis-backend-client/synthesis-backend.client.ts` | Execution Plane HTTP client |
| `apps/control-plane/src/lib/modules/cross-service-contracts/golden-synthesis-*.ts` | Zod mirrors of JSON Schemas |
| `apps/control-plane/src/lib/modules/admin/ops.service.ts` | Superadmin list/detail/cancel |
| `apps/control-plane/src/components/datasets/intake/*` | Intake UI (documents, contexts, progress, review) |
| `apps/control-plane/src/components/admin/ops/AdminOpsShell.svelte` | Platform Ops `#synthesis` tab |
| `apps/control-plane/src/components/admin/ops/SynthesisDetailPanel.svelte` | Ops detail panel |

## Application Use Cases

- **UC-1.6:** Upload and Manage Golden Datasets (synthesis is an intake path)
- **UC-1.12:** Golden synthesis from documents or contexts
- **UC-0.6:** Platform Ops visibility for synthesis jobs
