# Module: Golden Synthesis — Implementation Status

## Overview

Golden synthesis generates draft benchmark rows (with `input` and a typed `expected` result) from pasted context groups or uploaded documents, in the control plane's worker (live model or mock). Engineers review drafts and commit them as a golden dataset. Superadmins monitor jobs on Platform Ops (`/app/admin/ops#synthesis`). Gated by `FEATURE_GOLDEN_SYNTHESIS` (on by default outside production).

## Implementation Status: Implemented

## Implemented Capabilities

- **Document upload** — `POST /api/orgs/:orgId/datasets/documents` stores files via file-storage provider; records `datasetSourceDocuments`; audits `dataset.document.uploaded`
- **Start job** — `POST .../synthesis-jobs` validates mode/contexts/documents, estimates credits, inserts `goldenSynthesisJobs` (`queued`), queues a `golden_synthesis` worker job, stores its id as `executionJobId`
- **Run / poll** — the worker runs the job and records drafts (including `metadata.synthesis`); `GET .../synthesis-jobs/:jobId` returns the job and fails it if its worker job is gone
- **Commit** — `POST .../commit` requires `ready_for_review` and ≥1 sample; deducts credits (`golden_synthesis`); creates dataset; status `committed`
- **Cancel** — `DELETE .../:jobId` cancels the queued `golden_synthesis` job (at once if waiting, via its cancel flag if running) and sets `cancelled`; audits
- **Options** — `maxGoldensPerContext` (default 2), `includeExpectedOutput` (default true), `singleTurn` true
- **Modes** — `from_contexts`, `from_documents`, `from_images` (field extraction pre-fill from document images), `draft_criteria` (dataset criteria from a description; free, never committed, hidden from the drafts list)
- **Provider** — `deepeval`
- **Credits** — 2 per golden + 1 per source document; estimate at start; deduct on commit
- **UI** — Dataset intake tabs (From documents, From contexts, review table, progress)
- **Worker** — runs as a `golden_synthesis` queue job in the TypeScript worker (`synthesis-job.ts` → `synthesis-runner.ts`); `INFERENCE_MODE=mock` returns sample drafts
- **Ops** — Cross-tenant list/detail/cancel; the job also shows in the Platform Ops job queue tab
- **Tests** — Runner, prompt, document-text, flow and credit estimate tests (`test/modules/golden-synthesis/`)

## API Endpoints (Implemented)

| Method | Path | Auth | Permission | Purpose |
| --- | --- | --- | --- | --- |
| POST | `/api/orgs/:orgId/datasets/documents` | Yes | dataset.create | Upload source document |
| POST | `/api/orgs/:orgId/datasets/synthesis-jobs` | Yes | dataset.create | Start synthesis job |
| GET | `/api/orgs/:orgId/datasets/synthesis-jobs/:jobId` | Yes | dataset.read | Get/sync job |
| DELETE | `/api/orgs/:orgId/datasets/synthesis-jobs/:jobId` | Yes | dataset.create | Cancel job |
| POST | `/api/orgs/:orgId/datasets/synthesis-jobs/:jobId/commit` | Yes | dataset.create | Commit drafts to dataset |
| GET | `/api/admin/ops/synthesis-jobs` | Yes | superadmin | List jobs across tenants |
| GET | `/api/admin/ops/synthesis-jobs/:jobId` | Yes | superadmin | Job detail both planes |
| POST | `/api/admin/ops/synthesis-jobs/:jobId?action=cancel` | Yes | superadmin | Cancel on backend |

## Code Structure

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema.ts` | Types, collection names, defaults, allow-list |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service.ts` | Orchestration |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis-job.repository.ts` | Job CRUD |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/dataset-source-document.repository.ts` | Source docs |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/synthesis-job.ts` | Worker job handler |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/credit-costs.ts` | `estimateSynthesisCredits`, `goldenSynthesisPerGolden/PerDocument` |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/documents.ts` | Upload |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/synthesis-jobs/index.ts` | POST start |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/synthesis-jobs/[jobId]/index.ts` | GET + DELETE |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/synthesis-jobs/[jobId]/commit.ts` | POST commit |
| `apps/control-plane/src/pages/api/admin/ops/synthesis-jobs/index.ts` | Admin list |
| `apps/control-plane/src/pages/api/admin/ops/synthesis-jobs/[jobId].ts` | Admin detail/cancel |
| `apps/control-plane/src/components/datasets/intake/DatasetIntakeShell.svelte` | Intake orchestration |
| `apps/control-plane/src/components/datasets/intake/SynthesisOptionsForm.svelte` | Options |
| `apps/control-plane/src/components/datasets/intake/SynthesisJobProgress.svelte` | Progress |
| `apps/control-plane/src/components/datasets/intake/SynthesisReviewTable.svelte` | Review |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/synthesis-job.ts` | Queue job handler (worker) |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/synthesis-runner.ts` | Runs each mode, mock or live |
| `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/document-text.ts` | PDF, DOCX and text extraction |

## Supported Workflows

| User Flow | Status | Notes |
| --- | --- | --- |
| **UC-1.12 From contexts** | Supported | Context groups → job → review → commit |
| **UC-1.12 From documents** | Supported | Upload → job → review → commit |
| **UC-1.6 after commit** | Supported | Result is a normal golden dataset for UC-1.7 |
| **UC-0.6 Platform Ops synthesis** | Supported | `/app/admin/ops#synthesis` + job queue tab |
| **AI/ML Engineer Flow 3.1** | Supported | Synthesis is an additional intake path beside upload |

## Gaps: Design vs Implementation

| Topic | Status |
| --- | --- |
| Additional synthesis providers | DeepEval only |
| Multi-turn goldens | `singleTurn` hardcoded true |
| Tenant job history list | Intake flow only; history is Superadmin Ops |
| Charge credits at start | Charged/deducted on commit after generation |
| Document parsing | PDF and DOCX text extraction in the worker (`document-text.ts`); no OCR for scanned PDFs |

## Integration Points

- **Golden Dataset** — commit calls `GoldenDatasetService.createDataset`
- **Billing** — `CREDIT_COSTS.goldenSynthesisPerGolden` / `PerDocument`; usage reason `golden_synthesis`
- **Admin Ops** — `listSynthesisJobsForAdmin`, `getSynthesisJobDetailForAdmin`
- **Benchmark** — no direct link; committed datasets are selectable like any other
- **Audit** — four synthesis/document actions listed in module-context

## Enhancement Context

- Tenant-visible job history and resume-from-URL.
- Additional adapters beyond DeepEval.
- Charge-at-start vs charge-on-commit policy if abuse becomes an issue.
