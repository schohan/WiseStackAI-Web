# Benchmark scoring: how a run becomes a ranking

This page explains what happens between **Run benchmark** and the ranked results table. It covers the modules involved, the full run sequence, how each case is scored, and how models are ranked and recommended.

For the transport between the two planes (submit, polling, callbacks, leases), see [05-eval-pipeline.md](05-eval-pipeline.md). For datasets, task types and criteria, see [08-datasets-and-criteria.md](08-datasets-and-criteria.md).

## 1. Modules

```mermaid
flowchart LR
  subgraph CP["Control plane (apps/control-plane, MongoDB)"]
    UI["BenchmarkCreationWizard<br/>BenchmarkResultsDashboard<br/>criteria-checklist.ts"]
    API["/api/orgs/:orgId/benchmarks/:id/run<br/>/api/internal/benchmarks/:runId/*"]
    SVC["BenchmarkService<br/>benchmark.service.ts"]
    PAY["build-submit-payload.ts"]
    DTT["dataset-task-types.ts<br/>criteriaList · criteriaDatasetProblem"]
    RANKTS["model-ranking.ts<br/>rankingQuality · assignModelRanks"]
    BRIEF["decision-brief.ts"]
    CLIENT["backend client<br/>(HTTP + callbacks)"]
    UI --> API --> SVC
    SVC --> DTT
    SVC --> PAY --> CLIENT
    SVC --> RANKTS
    SVC --> BRIEF
  end

  subgraph EP["Execution plane (apps/execution-plane, Python)"]
    ROUTE["POST /evals/run<br/>GET /evals/:job/status|results"]
    RT["BenchmarkRuntime<br/>benchmark_runtime.py"]
    NORM["DatasetNormalizer<br/>dataset_normalizer.py"]
    ENG["BenchmarkEngine<br/>benchmark_engine.py"]
    FIELD["field_scoring.py"]
    RETR["retrieval_scoring.py"]
    JUDGE["judge_metrics.py<br/>score_judge_metrics"]
    AGG["ResultAggregator<br/>result_aggregator.py"]
    RANKPY["model_ranking.py<br/>assign_model_ranks"]
    STORE["job registry<br/>(checkpoints, leases)"]
    ROUTE --> RT
    RT --> NORM
    RT --> ENG
    ENG --> FIELD
    ENG --> RETR
    RT --> JUDGE
    RT --> AGG --> RANKPY
    RT --> STORE
  end

  CLIENT -- "eval-run-request.schema.json" --> ROUTE
  ROUTE -- "status / results" --> CLIENT
```

Both planes rank models. The execution plane assigns `rank` to each model summary. The control plane computes `rankingQuality` again when it builds recommendations, because it also filters by compliance, org model access and benchmark limits (section 6).

## 2. Run sequence

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as Wizard / results page
  participant SVC as BenchmarkService (CP)
  participant DB as MongoDB
  participant EP as Execution plane
  participant RT as BenchmarkRuntime
  participant LLM as Candidate & judge models

  User->>UI: Run benchmark
  UI->>SVC: POST /benchmarks/:id/run
  SVC->>DB: load benchmark, dataset version, prompt
  Note over SVC: Guards: prompt chosen ·<br/>datasetScoringForRun (field schema, criteria) ·<br/>case files present · judge allowed · credits
  SVC->>DB: deduct run credits, status = queued
  SVC->>EP: POST /evals/run (buildEvalSubmitPayload)
  SVC-->>UI: 202 Accepted

  EP->>RT: run()
  RT->>RT: normalize + validate records
  RT->>RT: validate_metrics, judge config required for judge metrics
  loop each unit = record × model × run (asyncio tasks)
    RT->>RT: begin_attempt (lease, checkpoint)
    RT->>LLM: inference (prompt template, files, tools)
    RT->>RT: _score_unit (section 3)
    opt judge metrics requested
      RT->>LLM: judge calls (rag-claim-v1)
    end
    RT->>RT: commit_checkpoint (retry up to max_attempts)
  end
  RT->>RT: aggregate → build_job_results → assign_model_ranks
  RT->>EP: status = completed + results

  alt callbacks enabled
    EP->>SVC: POST /api/internal/benchmarks/:runId/result
  else polling
    UI->>SVC: GET benchmark (poll)
    SVC->>EP: GET status, then results
  end
  SVC->>DB: persistBackendResults (per-case rows, summary)
  SVC->>SVC: generateBenchmarkRecommendations
  SVC->>DB: provider costs, refund unused credits
  UI-->>User: ranked table, case details, criteria checklist
```

A run that fails before results are saved, or whose results cannot be read within the retry budget, is marked failed and its credits are refunded (`refundCreditsIfNeeded`).

### Guards before submit

| Guard | Where | Fails when |
|---|---|---|
| Prompt version | `prompt-choice.ts` | No prompt is pinned for the benchmark or project |
| Field schema | `datasetScoringForRun` → `criteriaDatasetProblem` and the extraction check | Extraction dataset has no field schema |
| Criteria | same | A research or custom dataset has no criteria while `rubric_score` is selected |
| Case files | `samplesWithCaseFiles` / `case-file-run.ts` | A case references a file that is missing |
| Judge | `assertJudgeAllowed` | The chosen judge model is outside the org's model access list or the project's compliance rules |
| Credits | `deductRunCredits` | Not enough credits for records × models × runs |

## 3. Scoring one case

`_score_unit` runs deterministic scores first, then judge scores. Every score is between 0 and 1.

```mermaid
flowchart TD
  A[Model output for one case] --> B["BenchmarkEngine.score<br/>(deterministic)"]
  B --> C{record kind}
  C -- retrieval --> R["recall_at_5 · mrr · ndcg_at_5<br/>evidence: ranked_ids, first_relevant_rank"]
  C -- expects tool calls --> T["tool_accuracy · completion_rate · task_success_rate<br/>(ordered or flexible matching)"]
  C -- text --> X["accuracy / completeness (token overlap)<br/>output_presence · formatCompliance<br/>routing_* (topic + queue JSON)"]
  B --> F{"field schema and<br/>field metrics?"}
  F -- yes --> FS["field_accuracy + per-field field:&lt;name&gt; scores"]
  B --> O["optional: label_match, abstention"]
  R --> DONE
  T --> J
  X --> J
  FS --> J
  O --> J
  J{"judge metric requested<br/>and judge configured?"}
  J -- no --> DONE[RecordScore + evidence]
  J -- yes --> JM["score_judge_metrics<br/>(section 4)"] --> DONE
```

Retrieval cases return straight after deterministic scoring; they never call the judge.

## 4. Judge metrics

One `InferenceJudge` per run. Each metric asks the judge for JSON verdicts, then counts them. When a metric cannot be scored (no reference, no passages, no criteria) the case records `{"verdict": "not_scored", "reason": ...}` and the metric is left out of that case's scores, so it does not drag the average down.

| Metric | Judge is asked | Score | Not scored when |
|---|---|---|---|
| `faithfulness` | Extract the answer's claims; is each supported by the passages? | supported ÷ claims | no answer or no passages |
| `factual_correctness` | Claims of answer vs reference, both ways | F1 of precision and recall | no answer or no reference |
| `answer_relevancy` | Does the answer address the question? | 1 or 0 | no question or answer |
| `citation_accuracy` | Does each cited passage support its sentence? | supported ÷ cited sentences | answer cites nothing |
| `contextual_precision` / `_recall` / `_relevancy` | Is each passage relevant / is the reference covered? | ratios over passages | passages shared across candidates, or missing |
| `rubric_score` | Does the answer meet each criterion? | met ÷ criteria | no criteria, or no answer |

### rubric_score in detail

```mermaid
sequenceDiagram
  participant RT as BenchmarkRuntime
  participant J as score_judge_metrics
  participant M as Judge model

  Note over RT: self._criteria = criteria_list(payload.dataset.criteria)<br/>(strip list markers, dedupe, ≤25, ≤300 chars each)
  RT->>J: record, answer, metrics, criteria
  J->>J: rubric = dataset criteria + case rubric (deduped, dataset first)
  alt rubric empty or answer empty
    J-->>RT: evidence rubric_score = not_scored
  else
    J->>M: {question, answer, criteria}<br/>"A criterion it does not clearly meet is not met"
    M-->>J: {"verdicts":[{criterion, met, reason}, ...]}
    J->>J: score = met / len(rubric)
    J-->>RT: scores.rubric_score, evidence {score, met, criteria, verdicts}
  end
```

The results page reads `evidence.metrics.rubric_score` with `criteriaChecklist()` and shows "Meets N of M criteria" with a ✓ or ✗ and the judge's reason for each criterion.

## 5. Aggregation and ranking

1. **Per case:** `RecordScore.scores` (deterministic + judge).
2. **Per model:** `ResultAggregator.build_job_results` takes the mean of each metric over the cases that have it. Routing metrics divide by the planned case count, so a model that failed cases is not rewarded.
3. **Rank:** `assign_model_ranks` sorts by quality (high first), then cost (low first), then latency (low first). A judge model that is also a candidate gets rank 0 and is marked self-judged.

```mermaid
flowchart TD
  S[model summary scores] --> A{routing_ticket_pass?}
  A -- yes --> Q1[quality = routing_ticket_pass]
  A -- no --> B{rubric_score?}
  B -- yes --> Q2[quality = rubric_score]
  B -- no --> C{"field_accuracy?<br/>(Python only)"}
  C -- yes --> Q3[quality = field_accuracy]
  C -- no --> D{factual_correctness?}
  D -- yes --> Q4[quality = factual_correctness]
  D -- no --> E{ndcg_at_5?}
  E -- yes --> Q5[quality = ndcg_at_5]
  E -- no --> Q6["quality = mean of remaining metrics<br/>excluding faithfulness, citation, relevancy,<br/>contextual_*, label_match, field:*"]
```

Faithfulness, relevancy and retriever scores are diagnostics: they appear in the table but never decide the rank.

> **Known difference.** The control plane's `rankingQuality` (`model-ranking.ts`) skips the `field_accuracy` step that Python's `_quality` has. For extraction benchmarks the two can disagree; the stored `rank` comes from Python, the recommendations from TypeScript.

## 6. Recommendations

`generateBenchmarkRecommendations` (benchmark.service.ts) runs after results are saved:

```mermaid
flowchart LR
  M[models in the run] --> C[compliance filter] --> O[org model access] --> P[host prices applied]
  P --> S["score each: rankingQuality,<br/>total cost, mean latency"]
  S --> X["drop self-judged,<br/>drop models outside benchmark limits / workload profile"]
  X --> R1["performance = highest quality"]
  X --> R2["budget = lowest total cost"]
  X --> R3["balanced = best quality ÷ cost"]
```

For routing benchmarks, budget and balanced only consider models that completed every planned case.

## 7. Which metrics are suggested

The wizard pre-selects metrics from the dataset (`inferSuggestedMetrics`):

- Field extraction with a field schema → `field_accuracy`, `formatCompliance` (plus `line_item_f1` when a field is a list).
- Research and custom datasets (task types with `criteria: true`) → `rubric_score`, plus `factual_correctness` when cases have a reference answer.
- Every case a topic/queue routing JSON → the `routing_*` metrics.
- Otherwise, a metric pack for the dataset family: RAG → `faithfulness` + `factual_correctness` (or `answer_relevancy` without references); agent → `task_success_rate`, `tool_accuracy`; retrieval → `recall_at_5`, `mrr`, `ndcg_at_5`; safety → `label_match`; else `accuracy`, `completeness`. Sample datasets add their catalog metrics.

`metricsForDispatch` then drops retriever metrics when cases have no passages, and tool metrics on output-only datasets.

A dataset marked **includes images** (`hasImages`), or any case with files, limits candidate models to those that accept image input.

## Code map

| Concern | Control plane | Execution plane |
|---|---|---|
| Submit payload | `features/benchmarks/workflows/runs/benchmark.service.ts`, `build-submit-payload.ts` | `app/api/evals.py`, `app/contracts/schemas.py` |
| Normalize cases | — | `jobs/benchmarks/dataset_normalizer.py` |
| Deterministic scores | — | `benchmark_engine.py`, `field_scoring.py`, `retrieval_scoring.py` |
| Judge scores | `benchmark.schema.ts` (definitions) | `judge_metrics.py` |
| Aggregate and rank | `model-ranking.ts` | `result_aggregator.py`, `model_ranking.py` |
| Persist and recommend | `benchmark.service.ts` (`persistBackendResults`, `generateBenchmarkRecommendations`) | — |
| Results UI | `features/benchmarks/ui/BenchmarkResultsDashboard.svelte`, `criteria-checklist.ts` | — |
