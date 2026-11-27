# Module: Recommendation Engine

## Responsibility

Generates three-tier recommendations (Performance, Budget, Balanced) from evaluation results or scenario preset-to-registry matching. Recommendations are tied to a scenario candidate set and can be promoted into the scenario preset's final model list.

## Public API

No public routes — this is an internal module called by the Evaluation module and Preset module.

| Function | Purpose |
| --- | --- |
| `generateFromEvaluation(evaluationId)` | Produces three-tier recommendations from completed evaluation scores for the evaluated scenario candidates |
| `generateFromPresetMatch(presetId, matchedModels)` | Produces initial three-tier recommendations from scenario registry matching (no golden dataset) |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `evaluations` | Write | Writes `recommendations` field on the evaluation document |
| `evaluationResults` | Read | Reads per-sample scores for scoring |
| `stagedModels` | Read | Reads staged model metadata for cost and compliance data |
| `providers` | Read | Reads provider metadata for compliance and region data |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Model Registry module | Provides model pricing, benchmarks, and compliance data |
| Evaluation module | Provides per-sample scores from evaluation runs |

## Permissions Required

None — internal module. Access is controlled by the calling modules (Evaluation and Preset).

## Invariants

- Always produces exactly three recommendations (when sufficient models are available):
  - **Performance:** Maximum capability, regardless of cost.
  - **Budget:** Cost-optimized, meets minimum thresholds.
  - **Balanced:** Best value — optimal performance per dollar.
- Each recommendation includes: selected model, projected monthly cost, performance scores, scenario fit/confidence, compliance status where governed by policy, latency estimates, and a rationale summary.
- Recommendations operate over a candidate set: a scenario preset's shortlist, all matching scenario models when no shortlist exists, or a manually selected model set.
- Accepted recommendations can be promoted to the preset's final model selections; the recommendation engine itself remains deterministic and side-effect free.
- If only one model qualifies, a single recommendation is returned with an explanation.
- If no models qualify, an empty result is returned with a message explaining which constraints eliminated all candidates.
- Compliance policies are applied — non-compliant models are excluded from recommendations.
- Recommendations are deterministic given the same input data (no randomness in the ranking algorithm).

## Recommendation Structure

```
{
  performance: {
    modelId, providerId, displayName,
    projectedMonthlyCost,
    scores: { accuracy, completeness, latency, scenarioFit },
    confidence,
    complianceStatus: {},
    rationale: string
  },
  budget: { ... },
  balanced: { ... },
  metadata: {
    totalModelsConsidered: number,
    modelsExcluded: { reason: string, count: number }[],
    generatedAt: Date
  }
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/recommendation-engine/recommendation.schema.ts` | Interfaces for Recommendation output shape |
| `apps/control-plane/src/lib/modules/recommendation-engine/recommendation.service.ts` | Ranking algorithm, tier selection, rationale generation |
| `apps/control-plane/src/lib/modules/recommendation-engine/scoring.ts` | Scoring utilities (weighted scoring, normalization) |

## Application Use Cases

- **UC-1.5:** Get Three-Tier Recommendations
- **UC-1.7:** Run Custom Evaluation Against Golden Dataset (recommendations generated post-evaluation)
