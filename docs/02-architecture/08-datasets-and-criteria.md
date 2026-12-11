# Datasets, task types and criteria

A dataset is a versioned list of test cases in a project. Its **task type** answers "What are you testing?" and decides how cases are reviewed and which metrics a benchmark suggests. This page covers task types, criteria (including how the app drafts them), images, and how datasets are synthesized.

How a benchmark scores these datasets is in [07-benchmark-scoring.md](07-benchmark-scoring.md).

## 1. Task types

Defined in `apps/control-plane/src/lib/dataset-task-types.ts`.

| Task type | Typical use | Needs | Suggested metrics |
|---|---|---|---|
| `document_qa` | Answers grounded in documents | Passages and a reference answer | faithfulness, factual_correctness |
| `question_answering` | Q&A, optionally about images (was `image_qa`) | Reference answer | factual_correctness or accuracy |
| `field_extraction` | Pull fields out of documents or images | Field schema | field_accuracy, formatCompliance |
| `classification` | Labels, routing | Expected label or topic/queue JSON | label_match or routing_* |
| `summarization` | Summaries | Reference summary | accuracy, completeness |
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

Users either type criteria in **CriteriaEditor** or describe a good answer and let the app draft them. Drafting is a synthesis job with mode `draft_criteria`, so it uses the same async execution-plane path, PII scan and platform model as other synthesis.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant ED as CriteriaEditor.svelte
  participant API as /api/orgs/:orgId/datasets/synthesis-jobs
  participant SVC as GoldenSynthesisService
  participant EP as Worker (golden_synthesis job)
  participant LLM as Platform synthesis model
  participant DS as PUT /datasets/:datasetId

  User->>ED: describe a good answer (10–2000 chars)
  ED->>API: POST {mode: draft_criteria, criteriaDescription, taskType, projectId}
  API->>SVC: createJob
  Note over SVC: PII scan of the description<br/>(blocked if org requires a clean scan)<br/>creditsEstimated = 0
  SVC->>EP: queue golden_synthesis job
  EP->>LLM: criteriaPrompt(description, task label)
  LLM-->>EP: list of criteria
  EP->>EP: parseCriteria (needs ≥3, keeps ≤10)
  EP->>SVC: recordResult: criteriaList → draftCriteria (≤25)
  loop every 1 s, up to 120 s
    ED->>API: GET /synthesis-jobs/:jobId
    API->>SVC: getJob (reconcileWithJob)
  end
  API-->>ED: draftCriteria
  ED->>User: editable list
  User->>DS: Save task settings (criteria, hasImages, taskType)
```

Notes:

- A criteria draft is never committed (`commitJob` rejects it) and is hidden from the drafts list (`listDrafts`).
- If the model drafts nothing, the job fails with a message asking for a more detailed description.
- The mock execution plane (`test/support/execution-plane`) and Python's `mock_criteria` turn each sentence of the description into "Meets this requirement: …" plus two generic criteria.

## 3. Images

- A dataset is image-based when `hasImages` is set, or when any case has files.
- The benchmark wizard then only offers models that accept image input (`needsImageInput`).
- At run time the execution plane loads case files (`case_files.py`, `parts_for`) and attaches them to the model's messages.
- Case review shows the image layout for any task type with files (field extraction keeps its own layout).
- Save as test case (Quick Compare) sets `hasImages` when the case has files.
- There is no image uploader for non-extraction datasets yet; images come from synthesis `from_images`, samples, or Quick Compare.

## 4. Synthesizing cases

| Mode | Input | Output | Credits |
|---|---|---|---|
| `from_contexts` | Pasted text groups (PII scanned) | Draft cases | Per golden, on commit |
| `from_documents` | Uploaded documents | Draft cases | Per golden + per document, on commit |
| `from_images` | Document images of a field extraction dataset | One extraction case per image, field values pre-filled by a vision model | Per golden + per image, on commit |
| `draft_criteria` | A description of a good answer | Draft criteria | Free |

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as DatasetIntakeShell
  participant SVC as GoldenSynthesisService
  participant EP as Execution plane
  participant GDS as GoldenDatasetService

  User->>UI: upload documents / images or paste contexts
  UI->>SVC: createJob(mode, ...)
  SVC->>EP: POST synthesis job (golden-synthesis-request.schema.json)
  EP-->>SVC: status → ready_for_review + draft_samples
  SVC->>SVC: map drafts to cases, creditsCharged computed
  User->>UI: review, edit, keep or drop drafts
  UI->>SVC: commitJob(samples)
  SVC->>SVC: deduct credits
  SVC->>GDS: createDataset or appendSamples (new version)
  SVC->>SVC: link documents, audit "dataset.synthesis.committed"
```

## Code map

| Concern | Files |
|---|---|
| Task types, criteria helpers | `apps/control-plane/src/lib/dataset-task-types.ts` |
| Dataset model and persistence | `features/golden-datasets/.../golden-dataset.schema.ts`, `.repository.ts`, `.service.ts` |
| Suggested metrics | `features/golden-datasets/workflows/datasets/dataset-metrics.ts` |
| Task settings UI | `components/datasets/TaskTypePicker.svelte`, `DatasetTaskSettings.svelte`, `CriteriaEditor.svelte` |
| Synthesis (CP) | `features/golden-synthesis/workflows/synthesis/golden-synthesis.service.ts`, `pages/api/orgs/[orgId]/datasets/synthesis-jobs/*` |
| Synthesis (EP) | `app/jobs/synthesis/synthesis_runner.py`, `synthesis_live_runner.py`, `criteria_draft.py`, `app/api/synthesis.py` |
| Contracts | `contracts/golden-synthesis-request.schema.json`, `golden-synthesis-result.schema.json`, `eval-run-request.schema.json` (`dataset.criteria`) |
