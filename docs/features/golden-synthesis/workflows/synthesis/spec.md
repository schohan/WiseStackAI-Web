# Workflow: Synthesis

## Trigger and actor

A member with `dataset.create` uploads documents and starts a job. `dataset.read` polls it.

## Steps

1. Store source documents.
2. Create a `goldenSynthesisJobs` row and submit the Execution Plane request.
3. Sync draft samples and progress onto the job. The Control Plane maps the Execution Plane's `expected_output` into the typed dataset sample's `expected` value, preserves available source and context fields, and records provenance in `metadata.synthesis`. Older saved drafts are normalized on read.
4. Commit writes a golden dataset version. Cancel stops the backend job.

## Invariants

- Draft samples are not a dataset until commit.
- The job is org-scoped.
- Platform Ops can see every tenant's jobs. Tenant routes cannot.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/orgs/:orgId/datasets/synthesis-jobs` | Start a job |
| GET | `/api/orgs/:orgId/datasets/synthesis-jobs/:jobId` | Status |
| POST | `/api/orgs/:orgId/datasets/synthesis-jobs/:jobId/commit` | Commit drafts to a dataset |
| GET | `/api/admin/ops/synthesis-jobs` | Superadmin list |
| POST | `/api/admin/ops/synthesis-jobs/:jobId?action=cancel` | Superadmin cancel |

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service.ts` | Create, sync, commit, cancel |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema.ts` | Job and document types |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis-job.repository.ts` | Job persistence |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/dataset-source-document.repository.ts` | Source file metadata |
| `apps/control-plane/src/lib/modules/synthesis-backend-client/` | Execution Plane client. Stays a platform module |
| `apps/control-plane/src/components/datasets/intake/` | Intake UI. Stays under `apps/control-plane/src/components/` |
