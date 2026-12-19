# Feature: Golden synthesis

## Purpose

Turns pasted contexts, uploaded documents or document images into draft test cases, then commits the reviewed
cases as a golden dataset. It also drafts a few cases from an example prompt, and drafts a dataset's criteria from
a plain description of a good answer. Diagrams:
[Datasets, task types and criteria](../02-architecture/08-datasets-and-criteria.md).

Non-goals:

- The committed dataset belongs to [golden datasets](golden-datasets.md).
- Credit prices live in billing (`lib/features/billing/workflows/accounts/credit-costs.ts`).
- Only single-turn cases are generated (`singleTurn` is always true).

## Workflows

### Generate and commit

Trigger: a member with `dataset.create` starts a job from dataset intake (`POST datasets/synthesis-jobs`).

Modes:

| Mode | Input | Result | Credits |
| --- | --- | --- | --- |
| `from_contexts` | Pasted context groups | Draft cases | Charged on commit |
| `from_documents` | Uploaded `.pdf`, `.txt`, `.md`, `.docx` | Draft cases | Charged on commit |
| `from_images` | Document images of a field extraction dataset | One case per image, fields pre-filled by a vision model, file attached; the worker appends them to that dataset | Charged when added; unread images are free |
| `draft_cases` | An example prompt, its context, and the cases already written (not to be repeated) | Up to `CASE_DRAFT_MAX` (5) cases, edited in the dataset form | Charged when the drafts become ready |
| `draft_criteria` | `criteriaDescription` (10–2000 chars) and task type | Draft criteria for the editor (at most `DATASET_CRITERIA_MAX` kept) | Free |

Steps:

1. `POST datasets/documents` (`dataset.create`) stores source files through file storage and records them in
   `datasetSourceDocuments`.
2. `createJob` checks the feature switch, project access and mode input. Pasted text is scanned for PII; if the org
   requires a clean scan the job is refused. The credit estimate (2 per case + 1 per document; see `credit-costs.ts`)
   must be affordable (`assertGenerationAffordable`).
3. The model is resolved from platform models (`resolvePlatformModel`, use case `goldenSynthesis`, or
   `imageSynthesis` for images) and snapshotted on the job.
4. Insert a `goldenSynthesisJobs` row (`queued`) and enqueue a `golden_synthesis` job (payload holds ids only).
5. The worker (`synthesis-job.ts` → `synthesis-runner.ts`) moves the job through `parsing` and `generating`,
   extracts PDF/DOCX text (`document-text.ts`), calls the model (or returns sample drafts when
   `INFERENCE_MODE=mock`), and records drafts with provenance in `metadata.synthesis`. The job ends at
   `ready_for_review` with `creditsCharged` set from the actual draft count.
   Each document question names its task in the model's reply, so a question left out never shifts the passages of
   the ones after it (`parseTaskGoldens`).
6. A person checks the questions (`components/datasets/intake/SynthesisReview.svelte`). Each change is kept on the job
   by `PATCH datasets/synthesis-jobs/[jobId]` with `{ revision, edits, name?, description? }`. A page that missed
   another change gets 409 `REVIEW_CONFLICT`. Removed questions stay in `draftSamples` and are listed in `removedIds`.
7. `POST datasets/synthesis-jobs/[jobId]/commit` (`dataset.create`) needs `ready_for_review` and at least one
   question. It claims the job, charges for the questions kept and the documents read (reason `golden_synthesis`),
   creates the dataset as document Q&A, and marks the job `committed`. `finishReviewed` (`review-edits.ts`) makes
   `reference`, which the judges read, repeat the expected answer, and stores a blank answer as "expects nothing". If the save fails the credits are given back and the job stays `ready_for_review`.
8. `from_images` skips steps 6 and 7: the worker commits the stored drafts itself (`savePrefilled`), because they
   are checked on the dataset's review screen. The commit route, without `samples`, tries again after a failed save.

Invariants:

- A job is charged at most once, and only one save of it runs at a time (`claimSave`).
- An image that can't be read becomes a record with empty fields and `metadata.synthesis.unread`. The job fails only
  when no image could be read.
- Images can't be scanned for PII, so `from_images` is refused when the org requires a clean scan.
- Drafts are not a dataset until commit. `draft_cases` and `draft_criteria` jobs are never committed and are left
  out of the drafts list.
- Closing the dataset form while it drafts cancels the `draft_cases` job. One that isn't ready yet is never charged.
- A `draft_cases` job that runs out of credits when charging fails with no drafts.
- Statuses: `queued` → `parsing` → `generating` → `ready_for_review` → `committed`; also `failed`, `cancelled`.
- `provider` on the job is always `"deepeval"`; it is only a label. Generation uses the resolved platform model.

### List, poll, cancel

- `GET datasets/synthesis-jobs?projectId=` (`dataset.read`) lists the caller's open drafts in a project.
- `GET datasets/[datasetId]/image-batches` (`dataset.create`) lists the caller's unfinished image batches for a dataset,
  with what a new one may spend. They are left out of the project's drafts list.
- `GET datasets/synthesis-jobs/[jobId]` (`dataset.read`) returns the job and drafts. A running job whose queue job
  is gone is marked failed (`reconcileWithJob`).
- `POST datasets/synthesis-jobs/[jobId]/retry` (`dataset.create`) starts a failed generation again from the same
  documents or text, and cancels the failed job.
- `DELETE datasets/synthesis-jobs/[jobId]` (`dataset.create`) sets the queue job's cancel flag (a waiting job
  stops at once) and marks the job `cancelled`. 409 once its cases are saved or being saved.

## Access

| Check | Routes | Enforced by |
| --- | --- | --- |
| `dataset.create` | documents, start, commit, cancel | `requirePermission` in `pages/api/orgs/[orgId]/datasets/` |
| `dataset.read` | list, poll | same |
| Project access | start and list (`requireProjectAccess`); job routes (`requireSynthesisJobAccess` in `lib/features/golden-datasets/workflows/datasets/dataset-access.ts`) | another project's members get 404 |
| Superadmin | Platform Ops list, detail, cancel | `pages/api/admin/ops/synthesis-jobs/` |

## Data

| Collection | Access | Holds |
| --- | --- | --- |
| `goldenSynthesisJobs` | write | Mode, options, model snapshot, drafts, progress, credit estimate and charge, status |
| `datasetSourceDocuments` | write | Source file metadata (bytes in file storage) |
| `goldenDatasets`, `goldenDatasetVersions` | write on commit | Through `GoldenDatasetService` |
| `creditUsageRecords` | write | `golden_synthesis` charges, through billing |
| `jobQueue` | write | The `golden_synthesis` job |

## Config and flags

| Key | Effect |
| --- | --- |
| `FEATURE_GOLDEN_SYNTHESIS` (env) | In production synthesis is off unless `true` or `1`; elsewhere on. Off returns 403 `FEATURE_DISABLED`. Read in `src/lib/config.ts` (`features.goldenSynthesis`). |
| `platformModels.goldenSynthesis` (system config) | Model for text synthesis; falls back to `SYNTHESIS_INFERENCE_ID`, then an automatic default (`lib/modules/platform-models/platform-models.ts`). |
| `platformModels.imageSynthesis` | Vision model for `from_images`. |
| `INFERENCE_MODE` | `mock` returns sample drafts and calls no model. Defaults to `live` in production or when `LLM_OVERRIDE_URL` is set, `mock` otherwise. |

File size limits come from the shared file-storage settings.

## Operations

- Trigger: a person starts each job; there is no schedule.
- Cancel: tenant `DELETE datasets/synthesis-jobs/[jobId]`; superadmin
  `POST /api/admin/ops/synthesis-jobs/[jobId]?action=cancel` (`cancelSynthesisJobForAdmin` in
  `lib/modules/admin/ops.service.ts`).
- Failures: status and `errorMessage` are stored on the job. A failed job creates no dataset.
- Where to look: Platform Ops synthesis tab (`/app/admin/ops#synthesis`) and the job queue tab.
  Runbook: [datasets and drafting](../runbooks/07-datasets-and-drafting.md).

## Code map

| Path | Role |
| --- | --- |
| `lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service.ts` | Upload, create and queue, record results, reconcile, commit, cancel |
| `lib/features/golden-synthesis/workflows/synthesis/review-edits.ts` | Rules for changes made while checking questions |
| `lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema.ts` | Modes, statuses, options, upload allow-list |
| `lib/features/golden-synthesis/workflows/synthesis/golden-synthesis-job.repository.ts` | Job persistence |
| `lib/features/golden-synthesis/workflows/synthesis/dataset-source-document.repository.ts` | Source documents |
| `lib/features/golden-synthesis/workflows/synthesis/synthesis-job.ts` | Queue job handler |
| `lib/features/golden-synthesis/workflows/synthesis/synthesis-runner.ts` | Runs each mode, mock or live |
| `lib/features/golden-synthesis/workflows/synthesis/image-prefill.ts` | Image field pre-fill |
| `lib/features/golden-synthesis/workflows/synthesis/document-text.ts` | PDF, DOCX and text extraction |
| `components/datasets/intake/` | Intake UI |
| `components/datasets/DatasetImageBatch.svelte`, `ImageBatchStatus.svelte` | Adding document images, and a batch's progress |
| `pages/api/orgs/[orgId]/datasets/synthesis-jobs/` | Tenant job routes |

## Not built

- Multi-turn cases; synthesis providers other than the platform model.
- OCR for scanned PDFs.
- Full tenant job history (only open drafts are listed; history is in Platform Ops).
