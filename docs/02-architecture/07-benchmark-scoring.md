# Benchmark scoring: how a run becomes a ranking

This page explains what happens between **Run benchmark** and the ranked results table. It covers the modules involved, the full run sequence, how each case is scored, and how models are ranked and recommended.

For how a run is queued and taken by a worker (leases, checkpoints, takeover), see [05-eval-pipeline.md](05-eval-pipeline.md). For datasets, task types and criteria, see [08-datasets-and-criteria.md](08-datasets-and-criteria.md).

## 1. Modules

Everything below runs in the app's own code. The web process queues the run; a worker runs it. Paths are under `src/lib/features/benchmarks/workflows/`.

```mermaid
flowchart LR
  subgraph WEB["Web process"]
    UI["BenchmarkCreationWizard<br/>BenchmarkResultsDashboard<br/>criteria-checklist.ts"]
    API["/api/orgs/:orgId/benchmarks/:id/run"]
    SVC["BenchmarkService<br/>runs/benchmark.service.ts"]
    DTT["lib/dataset-task-types.ts<br/>criteriaDatasetProblem"]
    BRIEF["decision-brief.ts"]
    UI --> API --> SVC
    SVC --> DTT
    SVC --> BRIEF
  end

  Q[("MongoDB<br/>jobQueue · benchmarkUnitCheckpoints")]

  subgraph WORKER["Worker process"]
    JOB["runs/benchmark-job.ts<br/>benchmarkRunJobHandler"]
    RT["runtime/benchmark-runtime.ts<br/>runBenchmark"]
    NORM["runtime/dataset-normalizer.ts"]
    ENG["runtime/benchmark-engine.ts<br/>scoreRecord"]
    FIELD["runtime/field-scoring.ts"]
    RETR["runtime/retrieval-scoring.ts"]
    JUDGE["runtime/judge-metrics.ts<br/>scoreJudgeMetrics"]
    CKPT["runtime/unit-checkpoints.ts"]
    RANK["runs/model-ranking.ts<br/>assignModelRanks · rankingQuality"]
    JOB --> RT
    RT --> NORM
    RT --> ENG
    ENG --> FIELD
    ENG --> RETR
    RT --> JUDGE
    RT --> CKPT
    JOB -->|"persistRunResults"| RANK
  end

  SVC -- "queue benchmark_run" --> Q
  Q -- "claim" --> JOB
```

Ranking happens in one place, `model-ranking.ts`: `assignModelRanks` sets each model's stored `rank` when results are saved, and `generateBenchmarkRecommendations` uses the same `rankingQuality` when it filters by compliance, org model access and benchmark limits (section 6).

## 2. Run sequence

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as Wizard / results page
  participant SVC as BenchmarkService (web)
  participant DB as MongoDB
  participant W as Worker (runBenchmark)
  participant LLM as Candidate & judge models

  User->>UI: Run benchmark
  UI->>SVC: POST /benchmarks/:id/run
  SVC->>DB: load benchmark, dataset version, prompt
  Note over SVC: Guards: prompt chosen ·<br/>datasetScoringForRun (field schema, criteria) ·<br/>case files present · judge allowed · credits
  SVC->>DB: deduct run credits, status = queued, queue benchmark_run
  SVC-->>UI: 202 Accepted

  W->>DB: claim job, read cases, case files, credentials
  W->>W: normalize + validate records and metrics
  loop each unit = record × model × run (bounded concurrency)
    W->>LLM: inference (prompt template, files, tools)
    W->>W: score the unit (section 3)
    opt judge metrics requested
      W->>LLM: judge calls (rag-claim-v1)
    end
    W->>DB: save the unit checkpoint and progress (retry up to max attempts)
  end
  W->>DB: persistRunResults: per-case rows, per-model means, assignModelRanks
  W->>W: generateBenchmarkRecommendations
  W->>DB: provider costs, refund unused credits, finish the job
  UI->>SVC: GET benchmark (polling)
  UI-->>User: ranked table, case details, criteria checklist
```

A run that fails before results are saved, or whose job ends without recording it, is marked failed and its credits are refunded (`refundCreditsIfNeeded`).

### Guards before submit

All of these look only at the cases the run sends, so a quick check isn't refused for a problem in a later case. The Run step shows the same ones before anything is submitted (`dataset-run-facts.ts`, sent with the suggested metrics).

| Guard | Where | Fails when |
|---|---|---|
| Prompt version | `prompt-choice.ts` | No prompt is pinned for the benchmark or project |
| Field schema | `datasetScoringForRun` → `criteriaDatasetProblem` and the extraction check | Extraction dataset has no field schema |
| Criteria | same | A research or custom dataset has no criteria while `rubric_score` is selected |
| Case files | `caseFileRunProblem` (`case-file-run.ts`) | A case references a file that is missing, or cases have images and a chosen model cannot read them |
| Judge | `assertJudgeAllowed` | The chosen judge model is outside the org's model access list or the project's compliance rules |
| Settings | `refusedRunControl` (`run-controls.ts`) | A run setting is out of range, such as temperature 9 |
| Credits | `deductRunCredits` | Not enough credits: 1 per answer (cases × models × answers per case), plus 0.5 when any score uses the judge |

## 3. Scoring one case

The runtime scores each unit with deterministic scores first (`scoreRecord`), then judge scores. Every score is between 0 and 1.

```mermaid
flowchart TD
  A[Model output for one case] --> B["scoreRecord<br/>(deterministic)"]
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
  J -- yes --> JM["scoreJudgeMetrics<br/>(section 4)"] --> DONE
```

Token overlap (`accuracy`, shown as "Reference overlap", and `completeness`) is the share of the expected text's distinct words (letters and digits, case ignored) found in the answer: `overlapTokens` in `src/lib/features/benchmarks/workflows/runtime/text-overlap.ts`. The run results page uses the same helper to list and mark the words an answer missed.

Retrieval cases return straight after deterministic scoring; they never call the judge.

## 4. Judge metrics

One judge model per run. The wizard starts with the judge the project used last when it is on the suggested list, else another suggested model, preferably from a different maker than the models compared, and never one of them (`ui/judge-choice.ts`; update its list as models change). Each metric asks the judge for JSON verdicts, then counts them. When a metric cannot be scored (no reference, no passages, no criteria) the case records `{"verdict": "not_scored", "reason": ...}` and the metric is left out of that case's scores, so it does not drag the average down.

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
  participant RT as runBenchmark
  participant J as scoreJudgeMetrics
  participant M as Judge model

  Note over RT: criteria = criteriaList(dataset.criteria)<br/>(strip list markers, dedupe, ≤25, ≤300 chars each)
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
2. **Per model:** `persistRunResults` takes the mean of each metric over the cases that have it. Routing metrics divide by the planned case count, so a model that failed cases is not rewarded.
3. **Rank:** `assignModelRanks` (`model-ranking.ts`) sorts by quality (high first), then cost (low first), then latency (low first). A judge model that is also a candidate gets rank 0 and is marked self-judged.

```mermaid
flowchart TD
  S[model summary scores] --> A{routing_ticket_pass?}
  A -- yes --> Q1[quality = routing_ticket_pass]
  A -- no --> B{rubric_score?}
  B -- yes --> Q2[quality = rubric_score]
  B -- no --> C{"field_accuracy?"}
  C -- yes --> Q3[quality = field_accuracy]
  C -- no --> D{factual_correctness?}
  D -- yes --> Q4[quality = factual_correctness]
  D -- no --> E{ndcg_at_5?}
  E -- yes --> Q5[quality = ndcg_at_5]
  E -- no --> Q6["quality = mean of remaining metrics<br/>excluding faithfulness, citation, relevancy,<br/>contextual_*, label_match, field:*"]
```

Faithfulness, relevancy and retriever scores are diagnostics: they appear in the table but never decide the rank. `rankingMetrics` holds this order; the Run step uses it to say which score ranks the models, and to warn when none chosen can (they would then be ordered by cost).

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

The wizard pre-selects metrics from the dataset (`inferSuggestedMetrics` in `src/lib/features/golden-datasets/workflows/datasets/dataset-metrics.ts`):

- Field extraction with a field schema → `field_accuracy`, `formatCompliance` (plus `line_item_f1` when a field is a list).
- Research and custom datasets (task types with `criteria: true`) → `rubric_score`, plus `factual_correctness` when cases have a reference answer.
- Every case a topic/queue routing JSON → the `routing_*` metrics.
- Otherwise, a metric pack for the dataset family: RAG → `faithfulness` + `factual_correctness` (or `answer_relevancy` without references); agent → `task_success_rate`, `tool_accuracy`; retrieval → `recall_at_5`, `mrr`, `ndcg_at_5`; safety → `label_match`; `question_answering` and `summarization` with reference answers → `factual_correctness`, because a right answer can be worded many ways; else `accuracy`, `completeness`, which both compare the wording. Sample datasets add their catalog metrics.

The wizard loads the suggestions as soon as a dataset is chosen. Choosing another dataset or version picks them again (`scoresForDataset` in `src/lib/features/benchmarks/ui/dataset-scores.ts`): metrics the person added stay when the new dataset offers them, and the Run step names any of them it left out.

`metricsForDispatch` then drops retriever metrics when cases have no passages, and tool metrics on output-only datasets.

A dataset marked **includes images** (`hasImages`), or any case with files, limits candidate models to those that accept image input.

## Code map

Paths are under `src/lib/features/benchmarks/`.

| Concern | Code |
|---|---|
| Start a run, guards, queue | `workflows/runs/benchmark.service.ts` |
| Job handler | `workflows/runs/benchmark-job.ts` |
| Run units, retries, checkpoints | `workflows/runtime/benchmark-runtime.ts`, `unit-checkpoints.ts` |
| Normalize cases | `workflows/runtime/dataset-normalizer.ts` |
| Deterministic scores | `workflows/runtime/benchmark-engine.ts`, `field-scoring.ts`, `retrieval-scoring.ts` |
| Judge scores | `workflows/runtime/judge-metrics.ts` (definitions in `workflows/runs/benchmark.schema.ts`) |
| Aggregate and rank | `benchmark.service.ts` (`persistRunResults`), `workflows/runs/model-ranking.ts` |
| Recommend | `benchmark.service.ts` (`generateBenchmarkRecommendations`) |
| Results UI | `ui/BenchmarkResultsDashboard.svelte`, `criteria-checklist.ts` |
