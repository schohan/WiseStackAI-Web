# Module: Evaluation

## Responsibility

Orchestrates model evaluation runs against golden datasets — creating evaluation records, enqueuing execution jobs, storing per-sample results, and generating three-tier recommendations.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/evaluations` | List evaluations (filterable by team/project/status) |
| POST | `/api/orgs/:orgId/evaluations` | Create and enqueue a new evaluation run |
| GET | `/api/orgs/:orgId/evaluations/:evalId` | Get evaluation details, status, and results |
| DELETE | `/api/orgs/:orgId/evaluations/:evalId` | Cancel a queued/running evaluation or delete a completed one |
| GET | `/api/orgs/:orgId/evaluations/:evalId/results` | Get detailed per-sample results |
| GET | `/api/orgs/:orgId/evaluations/:evalId/recommendations` | Get the three-tier recommendations for a completed evaluation |
| POST | `/api/orgs/:orgId/evaluations/:evalId/export` | Export evaluation report as PDF/CSV |
| POST | `/api/orgs/:orgId/evaluations/:evalId/share` | Share evaluation results with other users/teams |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `evaluations` | Read/Write | Evaluation run records with status and configuration |
| `evaluationResults` | Read/Write | Per-sample scores and model responses |
| `presets` | Read | Load preset requirements for the evaluation |
| `goldenDatasets` | Read | Load dataset samples for execution |
| `models` | Read | Load model configuration for inference |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Preset module | Loads preset requirements to determine which models to evaluate |
| Golden Dataset module | Loads dataset samples for evaluation execution |
| Model Registry module | Loads model metadata and API configuration |
| Recommendation Engine | Generates three-tier recommendations from evaluation scores |
| Background Worker | Executes the evaluation asynchronously (calls AI provider APIs) |
| Job Queue | Enqueues evaluation execution jobs |
| Billing module | Checks tier limits on evaluations per month |
| Audit module | Logs evaluation creation, completion, and sharing |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `evaluation.run` | Create and execute an evaluation |
| `evaluation.read` | View evaluation details and results |
| `evaluation.export` | Export evaluation report |

## Invariants

- Evaluations are scoped to `organizationId`, with optional `teamId` and `projectId`.
- Evaluation creation validates: preset exists, dataset exists, selected models exist, user has permissions, and monthly evaluation limit is not exceeded.
- Evaluation statuses: `queued` -> `running` -> `complete` | `failed`. Status transitions are one-directional.
- The API returns `202 Accepted` with the evaluation ID when a run is enqueued. Clients poll for status.
- Per-sample results are stored individually in `evaluationResults` for granular analysis.
- Completed evaluations are linked to the preset version and dataset version used (for reproducibility).
- Evaluation count per month is enforced by tier limits (Free: 0, Team: 50, Platform: 200, Enterprise: unlimited).
- Failed evaluations include error details per model (rate limit, timeout, API error).

## Document Structures

### Evaluation

```
{
  _id, organizationId, teamId, projectId,
  presetId, datasetId, datasetVersion,
  modelIds: [],
  config: {
    metrics: [],
    runsPerSample: number,
    temperature: number,
    inferenceSettings: {}
  },
  status: "queued" | "running" | "complete" | "failed",
  progress: { completed: number, total: number },
  recommendations: {
    performance: { modelId, rationale, scores },
    budget: { modelId, rationale, scores },
    balanced: { modelId, rationale, scores }
  },
  startedAt, completedAt,
  createdBy,
  createdAt, updatedAt
}
```

### Evaluation Result (per sample per model)

```
{
  _id, evaluationId, organizationId,
  modelId, sampleIndex,
  input, expectedOutput, actualOutput,
  scores: { accuracy, completeness, hallucinationRate, formatCompliance },
  latencyMs, tokenUsage: { input, output },
  createdAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `src/lib/modules/evaluation/evaluation.schema.ts` | Interfaces for Evaluation, EvaluationResult, and config types |
| `src/lib/modules/evaluation/evaluation.repository.ts` | Data access for evaluations and evaluationResults collections |
| `src/lib/modules/evaluation/evaluation.service.ts` | Evaluation creation, validation, status management |
| `src/pages/api/orgs/[orgId]/evaluations/index.ts` | GET list, POST create |
| `src/pages/api/orgs/[orgId]/evaluations/[evalId]/index.ts` | GET detail, DELETE |
| `src/pages/api/orgs/[orgId]/evaluations/[evalId]/results.ts` | GET per-sample results |
| `src/pages/api/orgs/[orgId]/evaluations/[evalId]/recommendations.ts` | GET three-tier recommendations |
| `src/pages/api/orgs/[orgId]/evaluations/[evalId]/export.ts` | POST export report |

## Application Use Cases

- **UC-1.4:** Run Multi-Dimensional Model Analysis
- **UC-1.5:** Get Three-Tier Recommendations
- **UC-1.7:** Run Custom Evaluation Against Golden Dataset
- **UC-1.8:** Share and Export Evaluation Results
- **UC-1.9:** View Decision History
