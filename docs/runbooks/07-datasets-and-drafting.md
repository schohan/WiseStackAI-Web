# Runbook: Datasets and drafting

## What and when

A member builds a test dataset ("golden dataset") for benchmarks. They can upload a file, generate from documents or images, or draft cases from a prompt. Drafting and generating call a model and cost credits. Needs `dataset.create`.

## Code path

1. Entry points: the dataset test form's dataset step (`src/lib/features/benchmarks/ui/BenchmarkDatasetPicker.svelte`) or the project's Datasets page (`src/pages/app/projects/[projectId]/datasets.astro`).
   - **What fits a scenario** (the picker's "Fits …" group): `src/lib/find/scenario-fit.ts`, from `datasetTaskTypes` in `src/lib/modules/benchmark-scenarios/benchmark-scenario.catalog.ts`. The scenario API always takes `datasetTaskTypes` from the code, so a change needs no seed run.
   - Both open `src/components/datasets/DatasetImportSlideOver.svelte`: upload and generate in `src/components/datasets/intake/DatasetIntakeShell.svelte`, templates in `src/components/datasets/SampleDatasetGallery.svelte`.
   - **Reading a file:** `src/lib/features/golden-datasets/workflows/datasets/dataset-rows.ts` is the only file parser. The form uses it for the preview and the API uses it to save, so keep it free of database and Node imports. It reads `input` + `expectedOutput`, DeepEval, Ragas, the typed shape and logged requests. A row with no expected answer expects nothing; scores that compare with one skip it.
2. Draft from a prompt: `src/components/datasets/intake/PromptCaseBuilder.svelte`.
   - It shows the prompt as case 1 and reads `src/pages/api/orgs/[orgId]/datasets/generation-credits.ts` (balance and how much can be spent). Drafting starts only when the person presses **Draft 3 more cases**.
   - Case 1 keeps the comparison's files and id. The files and the chosen model's answer come from the benchmark's `sourceMatch` (`src/lib/features/quick-compare/workflows/quick-compare/chosen-answer.ts`), so drafts made before 2026-12-19 have neither.
   - Closing the panel or **Stop** cancels the job (`cancelDraftJob` in `src/lib/datasets/case-authoring.ts`). After 2 minutes the panel offers **Check again**, which waits for the same job. Closing the browser tab doesn't cancel it.
   - Save rules: `src/components/datasets/intake/prompt-cases.ts`.
3. Drafting and generating: `src/pages/api/orgs/[orgId]/datasets/synthesis-jobs/index.ts` → `GoldenSynthesisService.createJob` in `src/lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service.ts`:
   - picks the model with `resolvePlatformModel` (by input type, org first; see 02)
   - checks the estimate against the per-generation cap, the monthly budget and the balance (`assertGenerationAffordable` in `src/lib/modules/ai-defaults/ai-defaults.ts`)
   - queues a `golden_synthesis` job in the `jobQueue` collection. The queued job holds only the synthesis job's id; the worker reads the rest from the synthesis job.
4. A worker (`ROLE=worker` or `ROLE=all`) runs `src/lib/features/golden-synthesis/workflows/synthesis/synthesis-job.ts`:
   - `src/lib/features/golden-synthesis/workflows/synthesis/synthesis-runner.ts` runs the mode: criteria and case drafts, image pre-fill, or goldens from pasted contexts or uploaded documents. Prompts and reply parsers are in `src/lib/features/golden-synthesis/workflows/synthesis/synthesis-prompts.ts`; document Q&A chunking and distractors in `src/lib/features/golden-synthesis/workflows/synthesis/qa-cases.ts`.
   - Uploaded documents are read from storage; PDF and DOCX text comes from `src/lib/features/golden-synthesis/workflows/synthesis/document-text.ts`.
   - Each model call is tried up to 3 times on a bad reply, a 429 or a 5xx, with a short wait after a provider error.
   - `recordResult` stores the drafts. The page polls the job; a job that has gone quiet with no queued job left is failed (`reconcileWithJob`).
   - Drafted cases are charged 2 credits each, once, when they are ready (`claimReadyForReview`).
   - Generated datasets are charged on commit: 2 credits for each question kept plus 1 a document. Changes made while checking (`src/components/datasets/intake/SynthesisReview.svelte`) are kept on the job as `draftSamples`, `removedIds` and `reviewRevision`. `commitJob` claims the job first (`savingAt`), charges once per job, and gives the credits back (ledger reason `refund`, same `referenceId`) when the save fails.
   - Both charges use ledger reason `golden_synthesis` and can trigger the 80% budget warning (`warnIfNearBudget`).
5. Save: `src/pages/api/orgs/[orgId]/datasets/index.ts` → `GoldenDatasetService` in `src/lib/features/golden-datasets/workflows/datasets/golden-dataset.service.ts`. The dataset count is checked against `maxGoldenDatasets` (unlimited unless a billing override sets it). Personal data is scanned on save.

6. The dataset page: `src/components/datasets/DatasetManager.svelte` (list, `?dataset=<id>` links) → `src/components/datasets/DatasetViewer.svelte` (records, personal-data scan, who uses it, versions, delete).
   - **Versions:** a new version is added only while the dataset is still at the version it was made from; otherwise the save gets 409 `VERSION_CONFLICT`. Adding cases (drafts, "save as test case") tries again on the newer version, up to 3 times.
   - **Reviewing records** (`src/components/datasets/CaseLabeller.svelte`, opened by **Review records** or a record's **Review** / **Edit answer**, `?review=<record id>` in the address): for datasets that extract fields. A save changes only the fields the person edited (`src/components/datasets/labelling.ts`) and marks the record reviewed; with no edits it sends no answer, so the stored one stays as it is. A field set to `null` or an empty list "should be blank": a model that gives a value there scores 0 for it. A field missing from the answer is not scored.
   - **Where a review is saved:** the current version, in place, unless a benchmark run has used it (queued, running or completed). Then the first save starts a new version. `PATCH …/cases/<id>` gets 409 `CASE_CONFLICT` when the record's answer changed since it was opened, and 409 `VERSION_CONFLICT` when the dataset moved to another version. The page then shows the newer values and keeps the person's edits.
   - **Adding document images** (`src/components/datasets/DatasetImageBatch.svelte`, for datasets that extract fields): up to 50 images. The drawer reads its limits from `src/pages/api/orgs/[orgId]/datasets/[datasetId]/image-batches.ts`, uploads the images when the person starts, then queues a `from_images` job. The worker reads 4 images at a time and adds the records itself (`savePrefilled`), so the page can be closed. Each image read costs 3 credits; one that couldn't be read is added with empty fields, marked "Couldn't be read", and isn't charged. The dataset page shows the batch to the person who started it until it is added or dismissed (`src/components/datasets/ImageBatchStatus.svelte`).
   - **Search:** `?q=` on `src/pages/api/orgs/[orgId]/datasets/[datasetId]/versions.ts` searches every record of the version: id, input, context, expected answer and tags (`src/lib/features/golden-datasets/workflows/datasets/case-search.ts`).
   - **Delete:** refused while any benchmark uses the dataset, or has runs that did. `src/lib/features/golden-datasets/workflows/datasets/dataset-usage.ts` lists them.

## Data

| Collection or key | Notes |
| --- | --- |
| `goldenSynthesisJobs` | `mode`, `status`, `model`, `creditsEstimated`, `creditsCharged`, `draftSamples`, `savingAt` (a save in progress; taken over after 2 minutes), `resultVersion` |
| `goldenDatasets`, `goldenDatasetVersions` | Saved datasets; cases live on the version. `{datasetId, version}` is unique (migration 048) |
| `datasetSourceDocuments` | Uploaded documents for generation |
| `jobQueue` | `type: "golden_synthesis"`, `status`, `attempts`, `lastError`. Finished jobs are deleted after 7 days |
| `creditUsageRecords` | Reason `golden_synthesis`; `refund` with `spendReason: "golden_synthesis"` when a save failed |
| `systemConfig` (org) `aiDefaults.*` | Per-generation cap, monthly budget |

## Settings

Org AI defaults (Settings → AI defaults; see 03). The default models (see 02). The personal-data policy (Settings → Governance). `INFERENCE_MODE=live` for real drafts (`mock` returns sample drafts and calls nothing; see 06). A worker must be running: `pnpm dev:worker`, or `ROLE=all`.

## Test it

- Unit: `npx vitest run src/lib/features/golden-synthesis src/test/modules/golden-synthesis src/lib/datasets src/components/datasets src/test/modules/golden-datasets src/test/modules/ai-defaults`.
- Manual: from a Quick Compare, create a benchmark, go to the Dataset step, and choose "Create cases from this prompt". Expect case 1 only and no charge. Press **Draft 3 more cases · 6 credits**, check the 3 cases, then save.

## Debug it

- `db.goldenSynthesisJobs.find({organizationId: <id>}).sort({createdAt:-1}).limit(1)`: check `status`, `model.requestedInferenceId` and `errorMessage`.
- `db.systemConfig.find({scope: "org", scopeId: "<orgId>"})` shows the org's model choice and limits.
- `db.creditUsageRecords.find({organizationId: <id>, reason: "golden_synthesis"})` should show one charge per draft.
- `db.jobQueue.findOne({_id: ObjectId(<executionJobId>)})`: the worker's job, with `lastError`. Admin → Ops shows the same.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "This dataset has changed since you opened it" | Someone saved a version first | Reload and upload again |
| "Each record needs "input" and "expectedOutput"…" | The file has other column names | Rename the columns it lists |
| "CSV row N: expected 2 columns, found 3…" | Text with a comma isn't in double quotes | Quote it, or save as CSV from a spreadsheet |
| Records start with a lone `"` and lack their endings | Uploaded from a CSV before 2026-12-19 | See "Records cut by an old CSV upload" |
| A field scores 0 although the model's value looks right | The record says the field should be blank | Open the record with **Edit answer**, then fill the field or choose **Don't score it** |
| A reviewed record's values moved to another column, or a value is missing | Reviewed on the old Label cases screen, before 2026-12-19 | See "Answers changed by the old Label cases screen" |
| A dataset can't be deleted | The benchmarks it lists use it, or their past runs did | Delete those benchmarks first |
| `pnpm db:migrate` stops with "Some dataset versions are stored twice" | See "Two versions with one number" below | Fix those, then migrate again |
| "No model is available for drafting…" | Nothing resolves for that input type | Org admin chooses one; otherwise see 02 |
| "…more than the N your organization allows for one generation" | Per-generation cap | Use fewer cases, or raise it in AI defaults |
| "…of this month's N-credit generation budget is used" | Monthly budget | Raise it in AI defaults |
| "…your organization has N" | Balance | Top up (see 09) |
| "Organization has reached the dataset limit (N)" | A billing override sets `maxGoldenDatasets` | Raise or remove the override (see 09) |
| Drafted cases are off-topic or wrong | Weak model for drafting | Choose a stronger Text model; cases are marked "Drafted, check it" |
| A dataset is listed under "Other datasets" in benchmark setup | Its type isn't one the scenario takes | It can still be used. Change its type on the dataset page if it is wrong |
| "Drafting is taking longer than usual" | The model is slow, or no worker is running | **Check again**; it's the same draft, so it isn't charged twice |
| Stays "queued" | No worker is running | Start one; the job runs when it does |
| "No text could be read from X" | A scanned PDF (images only) or an empty file | Upload a text PDF, DOCX or text file |
| "Your organization requires a clean personal-data scan…" when adding images | The personal-data policy; images can't be scanned | Change it in Settings → Governance, or type the records in |
| "The N images were read, but the records haven't been added" | The save failed; the reason is under it and in `errorMessage` | Fix the reason, then **Add the records**. The images aren't read again |
| "The N images couldn't be read" | No image could be read: a provider error, or a model that can't read images | Check the Image model (see 02), then **Try again**. The images aren't uploaded again |
| "These questions were changed in another tab" | Two pages had the same generation open (`REVIEW_CONFLICT`) | **Load the latest**, then make the last change again |
| "Another dataset in this project has this name" while checking questions | The name was taken after the generation started | Type another name; the questions are kept |
| "18 of 20 questions were written" | The model left some out | Save those, or generate again. Only kept questions are charged |
| Scores compare with an answer somebody corrected | Saved from the generation review before 2026-12-19 | See "Corrected answers with an old reference" |
| Every draft is sample text | `INFERENCE_MODE` is `mock` | Set `INFERENCE_MODE=live` and restart the worker |

## Undo

Delete or archive the dataset from the library. Credits for drafts and commits aren't refunded, except when the save itself failed.

## Two versions with one number

Before migration 048, two saves at the same moment could both store, say, v2. The migration never picks one; it stops and names them. For each `<dataset id> v<number>`:

1. Back up the database.
2. `db.goldenDatasetVersions.find({datasetId: ObjectId("<dataset id>"), version: <number>}, {createdAt: 1, createdBy: 1, "metadata.sampleCount": 1})` shows both.
3. `db.goldenDatasets.findOne({_id: ObjectId("<dataset id>")}, {versions: 1})` shows which `versionId` the dataset lists.
4. If only one is listed, the other is left over from a save that failed: delete that document. If both are listed, ask the dataset's owner which cases are right, and remove the other document and its entry in `versions`.
5. Run `pnpm db:migrate` again.

## Records cut by an old CSV upload

Until 2026-12-19 the upload form split CSV rows at every comma, even inside double quotes. `"Hello, can you help?","Yes"` was saved as the question `"Hello` and the answer `can you help?"`. This lists datasets with records that look cut. It only reads:

```js
db.goldenDatasetVersions.aggregate([
  { $unwind: "$samples" },
  { $match: { $or: [{ "samples.input": /^"[^"]*$/ }, { "samples.expected.value": /^"[^"]*$|^[^"]*"$/ }] } },
  { $group: { _id: { datasetId: "$datasetId", version: "$version" }, records: { $sum: 1 }, example: { $first: "$samples.input" } } },
])
```

Records can't be repaired in place, because the rest of the text was never stored. Upload the original file again with **New version**, then point the benchmarks that used it at the new version and run them again. A text that really does hold one double quote is also listed, so look at the example first.

## Answers changed by the old Label cases screen

Before 2026-12-19, marking a record reviewed rebuilt its answer from the form's text. A `|` inside a line item moved its values to the wrong columns, and values outside the dataset's fields were dropped. The audit log keeps the answer before and after each save. This only reads:

```js
db.auditLogs.find(
  { action: "dataset.update", "after.caseId": { $exists: true }, timestamp: { $lt: ISODate("2026-12-19") } },
  { resourceId: 1, timestamp: 1, "before.expected": 1, "after.caseId": 1, "after.version": 1, "after.expected": 1 },
)
```

Where the two answers differ in a way the person didn't intend, open the record with **Edit answer** and correct it. Values outside the dataset's fields can't be typed there: upload a corrected file as a new version.

## Corrected answers with an old reference

Before 2026-12-19, correcting a generated answer changed `expected` but not `reference`, which the AI judges compare with. This lists the records. It only reads:

```js
db.goldenDatasetVersions.aggregate([
  { $unwind: "$samples" },
  { $match: {
    "samples.metadata.synthesis": { $exists: true }, "samples.reference": { $exists: true }, "samples.expected.type": "equals",
    $expr: { $ne: ["$samples.reference", "$samples.expected.value"] },
  } },
  { $project: { datasetId: 1, version: 1, id: "$samples.id", reference: "$samples.reference", expected: "$samples.expected.value" } },
])
```

`expected` is what the person typed. Back up the database, then correct each record listed, using its `_id` (the version), `id` and `expected`:

```js
db.goldenDatasetVersions.updateOne(
  { _id: ObjectId("<_id>") },
  { $set: { "samples.$[row].reference": "<expected>" } },
  { arrayFilters: [{ "row.id": "<id>" }] },
)
```

Run the benchmarks that use the version again: earlier scores used the old answer.
