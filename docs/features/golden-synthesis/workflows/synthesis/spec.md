# Workflow: Synthesis

## Trigger and actor

A member with `dataset.create` starts a job. `dataset.read` polls it.

## Modes

| Mode | Input | Result | Credits |
| --- | --- | --- | --- |
| `from_contexts` | Pasted text groups | Draft cases | Charged on commit |
| `from_documents` | Uploaded documents | Draft cases | Charged on commit |
| `from_images` | Document images of a field extraction dataset | One extraction case per image, field values pre-filled by a vision model, file attached | Charged on commit |
| `draft_criteria` | `criteriaDescription` (10–2000 chars) and `taskType` | `draftCriteria` (3–10 criteria) | Free; never committed |

## Steps

1. Store source documents (document and image modes). Scan pasted text, including a criteria description, for PII; block it if the org requires a clean scan.
2. Create a `goldenSynthesisJobs` row and queue a `golden_synthesis` worker job.
3. The worker records progress and draft samples on the job. It maps each draft's expected output into the typed dataset sample's `expected` value, preserves available source and context fields, and records provenance in `metadata.synthesis`. Older saved drafts are normalized on read.
4. Commit writes a golden dataset version and charges credits. Cancel stops the backend job.
5. For `draft_criteria`, sync stores `draftCriteria` and the job ends at `ready_for_review`. The editor shows the list; the dataset saves it through the dataset `PUT`. Commit rejects these jobs, and they are left out of the drafts list.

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
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/synthesis-runner.ts` | Runs each synthesis mode in the worker |
| `apps/control-plane/src/components/datasets/intake/` | Intake UI. Stays under `apps/control-plane/src/components/` |
