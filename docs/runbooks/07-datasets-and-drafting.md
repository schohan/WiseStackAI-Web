# Runbook: Datasets and drafting

## What and when

A member builds a test dataset ("golden dataset") for benchmarks. They can upload a file, generate from documents or images, or draft cases from a prompt. Drafting and generating call a model and cost credits. Needs `dataset.create`.

## Code path

1. Entry points: the benchmark wizard's dataset step (`apps/control-plane/src/lib/features/benchmarks/ui/BenchmarkDatasetPicker.svelte`) or the project's Datasets page (`apps/control-plane/src/pages/app/projects/[projectId]/datasets.astro`).
2. Draft from a prompt: `apps/control-plane/src/components/datasets/intake/PromptCaseBuilder.svelte`.
   - It first reads `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/generation-credits.ts` (balance and how much can be spent), then drafts 3 cases.
   - Save rules: `apps/control-plane/src/lib/datasets/case-authoring.ts`.
3. Drafting and generating: `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/synthesis-jobs/index.ts` → `GoldenSynthesisService.createJob` in `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service.ts`:
   - picks the model with `resolvePlatformModel` (by input type, org first; see 02)
   - checks the estimate against the per-generation cap, the monthly budget and the balance (`assertGenerationAffordable` in `apps/control-plane/src/lib/modules/ai-defaults/ai-defaults.ts`)
   - submits to `apps/execution-plane/app/api/synthesis.py` (`POST /jobs/synthesis`). Case drafts are built in `apps/execution-plane/app/jobs/synthesis/case_draft.py`.
4. The page polls the job; `syncJob` copies the results back.
   - Drafted cases are charged 2 credits each, once, when they are ready (`claimReadyForReview`).
   - Generated datasets are charged on commit: 2 credits a case plus 1 a document.
   - Both charges use ledger reason `golden_synthesis` and can trigger the 80% budget warning (`warnIfNearBudget`).
5. Save: `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/index.ts` → `GoldenDatasetService` in `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/golden-dataset.service.ts`. The dataset count is checked against `maxGoldenDatasets` (unlimited unless a billing override sets it). Personal data is scanned on save.

## Data

| Collection or key | Notes |
| --- | --- |
| `goldenSynthesisJobs` | `mode`, `status`, `model`, `creditsEstimated`, `creditsCharged`, `draftSamples` |
| `goldenDatasets`, `goldenDatasetVersions` | Saved datasets; cases live on the version |
| `datasetSourceDocuments` | Uploaded documents for generation |
| `creditUsageRecords` | Reason `golden_synthesis` |
| `systemConfig` (org) `aiDefaults.*` | Per-generation cap, monthly budget |

## Settings

Org AI defaults (Settings → AI defaults; see 03). The default models (see 02). The personal-data policy (Settings → Governance).

## Test it

- Unit: `npx vitest run apps/control-plane/src/lib/features/golden-synthesis apps/control-plane/src/lib/datasets apps/control-plane/src/test/modules/golden-datasets apps/control-plane/src/test/modules/ai-defaults`.
- Python: `pnpm test:bg:py` (includes `apps/execution-plane/tests/test_case_draft.py`).
- Manual: from a Quick Compare, create a benchmark, go to the Dataset step, and choose "Create cases from this prompt". Expect 3 drafted cases and "6 credits · N left"; then save.

## Debug it

- `db.goldenSynthesisJobs.find({organizationId: <id>}).sort({createdAt:-1}).limit(1)`: check `status`, `model.requestedInferenceId` and `errorMessage`.
- `db.systemConfig.find({scope: "org", scopeId: "<orgId>"})` shows the org's model choice and limits.
- `db.creditUsageRecords.find({organizationId: <id>, reason: "golden_synthesis"})` should show one charge per draft.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "No model is available for drafting…" | Nothing resolves for that input type | Org admin chooses one; otherwise see 02 |
| "…more than the N your organization allows for one generation" | Per-generation cap | Use fewer cases, or raise it in AI defaults |
| "…of this month's N-credit generation budget is used" | Monthly budget | Raise it in AI defaults |
| "…your organization has N" | Balance | Top up (see 09) |
| "Organization has reached the dataset limit (N)" | A billing override sets `maxGoldenDatasets` | Raise or remove the override (see 09) |
| Drafted cases are off-topic or wrong | Weak model for drafting | Choose a stronger Text model; cases are marked "Drafted, check it" |

## Undo

Delete or archive the dataset from the library. Credits for drafts and commits aren't refunded.
