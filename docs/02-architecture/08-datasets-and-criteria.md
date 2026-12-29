# Datasets, task types and criteria

A dataset is a versioned list of test cases in a project. Its **task type** answers "What are you testing?" and decides how cases are reviewed and which metrics a benchmark suggests. This page covers task types, criteria (including how the app drafts them), images, and how cases are synthesized or drafted.

How a benchmark scores these datasets is in [07-benchmark-scoring.md](07-benchmark-scoring.md).

## 1. Task types

Defined in `src/lib/dataset-task-types.ts`.

| Task type | Typical use | Needs | Suggested metrics |
|---|---|---|---|
| `document_qa` | Answers grounded in documents | Passages and a reference answer | faithfulness, factual_correctness |
| `question_answering` | Q&A, optionally about images (was `image_qa`) | Reference answer | factual_correctness (accuracy, completeness when no case has an answer) |
| `field_extraction` | Pull fields out of documents or images | Field schema | field_accuracy, formatCompliance |
| `classification` | Labels, routing | Expected label or topic/queue JSON | label_match or routing_*; accuracy, completeness for labels typed as plain answers |
| `summarization` | Summaries | Reference summary | factual_correctness |
| `research` | Research agents, long answers | **Criteria** | rubric_score (+ factual_correctness with references) |
| `retrieval` | Rank document ids | Relevant ids | recall_at_5, mrr, ndcg_at_5 |
| `chat_agent` | Multi-turn and tool-using agents | Expected tool calls or outputs | task_success_rate, tool_accuracy |
| `custom` | Anything else | **Criteria** | rubric_score |

Fields stored on a dataset (`golden-dataset.schema.ts`):

- `taskType` — one of the above.
- `fieldSchema` — field extraction only.
- `criteria: string[]` — up to 25 pass/fail statements, each up to 300 characters. Required for `research` and `custom` before a `rubric_score` run (`criteriaDatasetProblem`).
- `hasImages: boolean` — the "Cases include images" toggle. Any task type can set it.

```mermaid
flowchart LR
  TT[taskType] --> REV["case review layout<br/>(case-review.ts)"]
  TT --> SUG["suggested metrics<br/>(inferSuggestedMetrics)"]
  CR[criteria] --> SUG
  CR --> RUN["rubric_score at run time"]
  HI["hasImages or any case with files"] --> VIS["only vision-capable<br/>candidate models"]
  HI --> REV
  FS[fieldSchema] --> SUG
  FS --> RUN2["field_accuracy at run time"]
```

## 2. Criteria

Criteria describe what a good answer does, for example "Cites at least two sources" or "States the date range of the data". Every case is judged against the dataset's criteria; a case may add its own (`rubric`), which are checked after the dataset's.

Users either type criteria in **CriteriaEditor** or describe a good answer and let the app draft them. Drafting is a synthesis job with mode `draft_criteria`, so it uses the same queued worker job, PII scan and platform model as other synthesis.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant ED as CriteriaEditor.svelte
  participant API as /api/orgs/:orgId/datasets/synthesis-jobs
  participant SVC as GoldenSynthesisService
  participant W as Worker (golden_synthesis job)
  participant LLM as Platform synthesis model
  participant DS as PUT /datasets/:datasetId

  User->>ED: describe a good answer (10–2000 chars)
  ED->>API: POST {mode: draft_criteria, criteriaDescription, taskType, projectId}
  API->>SVC: createJob
  Note over SVC: PII scan of the description<br/>(blocked if org requires a clean scan)<br/>creditsEstimated = 0
  SVC->>W: queue golden_synthesis job
  W->>LLM: criteriaPrompt(description, task label)
  LLM-->>W: list of criteria
  W->>W: parseCriteria (needs ≥3, keeps ≤10)
  W->>SVC: recordResult: criteriaList → draftCriteria (≤25)
  loop every 1 s, up to 120 s
    ED->>API: GET /synthesis-jobs/:jobId
    API->>SVC: getJob (reconcileWithJob)
  end
  API-->>ED: draftCriteria
  ED->>User: editable list
  User->>DS: Save task settings (criteria, hasImages, taskType)
```

Notes:

- A criteria draft is never committed (`commitJob` rejects it) and is hidden from the drafts list.
- If the model drafts nothing, the job fails with a message asking for a more detailed description.
- In mock inference mode, `mockCriteria` (`synthesis-prompts.ts`) turns each sentence of the description into "Meets this requirement: …" plus two generic criteria.

## 3. Images

- A dataset is image-based when `hasImages` is set, or when any case has files.
- The dataset test form then only offers models that accept image input (`needsImageInput`).
- At run time the worker reads case files from storage (`CaseFileCache` in `lib/features/benchmarks/workflows/runtime/case-files.ts`) and attaches them to the model's messages.
- Case review shows the image layout for any task type with files (field extraction keeps its own layout).
- Save as test case (Quick Compare) sets `hasImages` when the case has files.
- Only field extraction datasets have an image uploader (`components/datasets/DatasetImageBatch.svelte`, which runs `from_images`). Other datasets get images from sample datasets or from Quick Compare (save as test case).

## 4. Synthesizing cases

| Mode | Input | Output | Credits |
|---|---|---|---|
| `from_contexts` | Pasted text groups (PII scanned) | Draft cases | Per golden, on commit |
| `from_documents` | Uploaded documents | Draft cases | Per golden + per document, on commit |
| `from_images` | Document images of a field extraction dataset | One extraction case per image, field values pre-filled by a vision model | Per golden + per image read, when the worker adds them |
| `draft_criteria` | A description of a good answer | Draft criteria | Free |
| `draft_cases` | One example prompt (and optional shared context) | Up to 5 starter cases (the UI asks for 3) | Per drafted case, when the draft is ready |

`draft_criteria` and `draft_cases` are draft-only modes (`DRAFT_ONLY_SYNTHESIS_MODES`): their output is edited in place and never committed, and they are hidden from the drafts list.

**Draft cases.** In the "start from a prompt" path (`components/datasets/intake/PromptCaseBuilder.svelte`), case 1 is the prompt, with the comparison's files and, on request, the answer of the model picked there. Nothing is spent until the person presses **Draft 3 more cases**, which queues a `draft_cases` job. It follows case 1 as it reads now, with the shared context, and lists the other cases (`caseExisting`) so they aren't written again. Closing the form or pressing **Stop** cancels the job, and a job that isn't ready yet is never charged. The worker asks the platform model for input and expected-output pairs that follow the example prompt (`casePrompt`, `parseCases`); mock mode returns "Variation N of: …" placeholders (`mockCases`). When the draft is ready the service charges credits per drafted case. The user edits the cases, adds their own (up to 50), and saves them with the dataset form, which creates the dataset. A blank optional answer is stored as nothing to compare (`contains: []`), and records a model drafted keep `metadata.source: "drafted"`, shown as a "Drafted" badge.

`from_images` has no commit request: the worker adds the records and charges for them, and people check them on the dataset's review screen. The commit flow for the other modes:

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as DatasetIntakeShell
  participant SVC as GoldenSynthesisService
  participant W as Worker (golden_synthesis job)
  participant GDS as GoldenDatasetService

  User->>UI: upload documents or paste contexts
  UI->>SVC: createJob(mode, ...)
  SVC->>W: queue golden_synthesis job
  W->>W: read documents, draft cases with the platform model
  W-->>SVC: status → ready_for_review + draft samples
  SVC->>SVC: map drafts to cases, creditsCharged computed
  User->>UI: review, edit, keep or drop drafts
  UI->>SVC: commitJob(samples)
  SVC->>SVC: claim the job, deduct credits (given back if the save fails)
  SVC->>GDS: createDataset
  SVC->>SVC: link documents, audit "dataset.synthesis.committed"
```

## Code map

| Concern | Files |
|---|---|
| Task types, criteria helpers | `src/lib/dataset-task-types.ts` |
| Dataset model and persistence | `lib/features/golden-datasets/workflows/datasets/` (`golden-dataset.schema.ts`, `.repository.ts`, `.service.ts`) |
| Suggested metrics | `lib/features/golden-datasets/workflows/datasets/dataset-metrics.ts` |
| Task settings UI | `components/datasets/TaskTypePicker.svelte`, `DatasetTaskSettings.svelte`, `CriteriaEditor.svelte` |
| PII scan | `lib/features/golden-datasets/workflows/datasets/pii-scan.ts`, `pii-policy.ts` |
| Synthesis (web) | `lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service.ts`, `pages/api/orgs/[orgId]/datasets/synthesis-jobs/` |
| Synthesis (worker) | `lib/features/golden-synthesis/workflows/synthesis/synthesis-job.ts`, `synthesis-runner.ts`, `synthesis-prompts.ts`, `image-prefill.ts` |
| Drafting from the UI | `lib/datasets/case-authoring.ts` (`runDraftJob`: polls every 1 s, up to 120 s), `components/datasets/intake/PromptCaseBuilder.svelte`, `CriteriaEditor.svelte` |
