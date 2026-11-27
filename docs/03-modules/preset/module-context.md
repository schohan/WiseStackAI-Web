# Module: Preset

## Responsibility

Manages reusable **scenario presets** that map a user's application scenario to matching LLM candidates. A preset can start with limited scenario input and become more precise as the user adds quality targets, latency targets, provider preferences, context needs, evaluation criteria, a model selection, canonical dataset, and final model selections.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/presets` | List presets in the organization (filterable by team/project) |
| POST | `/api/orgs/:orgId/presets` | Create a new preset |
| GET | `/api/orgs/:orgId/presets/:presetId` | Get preset details with matched recommendations |
| PUT | `/api/orgs/:orgId/presets/:presetId` | Update preset requirements |
| DELETE | `/api/orgs/:orgId/presets/:presetId` | Delete a preset |
| POST | `/api/orgs/:orgId/presets/:presetId/match` | Re-match scenario preset against the current registry state |
| POST | `/api/orgs/:orgId/presets/:presetId/clone` | Clone a preset (for modification) |
| POST | `/api/orgs/:orgId/presets/:presetId/share` | Share a preset with another team or make it org-wide |
| PUT | `/api/orgs/:orgId/presets/:presetId/canonical-dataset` | Link (or unlink) a golden dataset as the canonical validation suite for this preset |
| POST | `/api/orgs/:orgId/presets/:presetId/accept-evaluation` | Accept a completed evaluation result as the preset's validated selection (promotes a model to "current champion") |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `presets` | Read/Write | Saved requirement profiles |
| `stagedModels` | Read | Matched against during recommendation generation |
| `providers` | Read | Provider metadata for matching |
| `compliancePolicies` | Read | Org compliance policies filter non-compliant models |
| `goldenDatasets` | Read | Validate that a linked canonical dataset exists and is accessible to the team |
| `evaluations` | Read | Validate that the evaluation being accepted is completed and belongs to the same org |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Model Registry module | Matches scenario presets against available models |
| Recommendation Engine | Generates three-tier recommendations from matched models |
| Compliance module | Filters non-compliant models based on org policies |
| Organization module | Validates orgId and org-level settings |
| Audit module | Logs preset CRUD operations |
| Golden Dataset module | Validates canonical dataset exists and is accessible before linking |
| Evaluation module | Validates evaluation is completed before accepting as validated selection; reads model-selection/all-matching candidate source, `modelIds`, and three-tier recommendations from the evaluation |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `preset.create` | Create a preset |
| `preset.read` | View preset details and recommendations |
| `preset.update` | Update preset requirements; link/unlink canonical dataset; accept validated selection |
| `preset.delete` | Delete a preset |

## Invariants

- Presets are scoped to `organizationId`, optionally to `teamId` and `projectId`.
- Preset names must be unique within their scope (team or project).
- When a preset is saved or updated, it is automatically matched against the registry to produce initial scenario matches.
- A preset may store `shortlistedModelIds`. Evaluations default to the model selection; if no model selection exists, the user can explicitly run on all models matching the scenario preset.
- A preset may store `finalModelSelections`, the models accepted after recommendations/evaluations for the scenario.
- Presets can be shared across teams (subject to org policy). Shared presets are read-only for non-owning teams.
- Preset count is enforced by tier limits (Free: 3, others: unlimited).
- Compliance policies are applied during matching — non-compliant models are excluded unless explicitly overridden.
- `canonicalDataset` is optional. A preset without one is fully functional — pure registry matching still applies. Only the team (or org) that owns the preset may link or unlink the canonical dataset.
- `validatedSelection` can only be written via `POST .../accept-evaluation`. The accepted evaluation must be in `completed` status and belong to the same `organizationId`. Accepting an evaluation also writes `acceptedForPresetId` back to the evaluation document.
- Accepting a new evaluation replaces the previous `validatedSelection` on the preset; the previous evaluation record is preserved and its `acceptedForPresetId` is cleared.
- Unlinking the canonical dataset (`PUT .../canonical-dataset` with `null`) clears `canonicalDataset` but does **not** clear `validatedSelection` — the champion model remains known.

## Document Structure

```
{
  _id, organizationId, teamId, projectId,
  name, description,
  requirements: {
    scenario,
    qualityTargets: {},
    maxLatency: { p50, p95, p99 },
    providerPreferences: { preferred: [], excluded: [] },
    contextWindow,
    evaluationCriteria: []
  },
  shortlistedModelIds: [],
  finalModelSelections: [{
    modelId,
    sourceEvaluationId,
    recommendationTier: "performance" | "budget" | "balanced",
    selectedAt: Date,
    selectedBy: string
  }],
  sharing: { scope: "team" | "org", sharedWith: [] },

  // Optional: the golden dataset used to validate models for this workload.
  // When set, drift re-evaluation and "Accept as Validated Selection" use this
  // dataset automatically rather than requiring the engineer to pick one each time.
  canonicalDataset?: {
    datasetId: string,
    datasetVersion: number,
    linkedAt: Date,
    linkedBy: string   // userId
  },

  // Optional: the model currently validated for this preset via an accepted evaluation.
  // Represents the "current champion" — the model proven against the canonical dataset.
  validatedSelection?: {
    evaluationId: string,
    modelId: string,
    tier: "performance" | "budget" | "balanced",  // which recommendation tier was accepted
    acceptedAt: Date,
    acceptedBy: string  // userId
  },

  createdBy,
  createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/preset/preset.schema.ts` | Interfaces for Preset document, requirements shape, `CanonicalDatasetLink`, `ValidatedSelection` |
| `apps/control-plane/src/lib/modules/preset/preset.repository.ts` | Data access for presets collection; `setCanonicalDataset`, `setValidatedSelection`, `clearValidatedSelection` |
| `apps/control-plane/src/lib/modules/preset/preset.service.ts` | Preset CRUD, matching orchestration, sharing logic; `linkCanonicalDataset`, `acceptEvaluation` |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/[presetId]/index.ts` | GET detail, PUT update, DELETE |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/[presetId]/match.ts` | POST re-match |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/[presetId]/clone.ts` | POST clone |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/[presetId]/canonical-dataset.ts` | PUT link/unlink canonical dataset |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/[presetId]/accept-evaluation.ts` | POST accept evaluation as validated selection |

## Application Use Cases

- **UC-1.3:** Create and Manage Scenario Presets (including model selection and optional canonical dataset linkage)
- **UC-1.4:** Run Multi-Dimensional Model Analysis
- **UC-1.5:** Get Three-Tier Recommendations
- **UC-1.7:** Run Custom Evaluation Against Golden Dataset (model selection or all matching scenario models; post-completion: accept as validated selection/final model)
- **UC-1.9:** View Decision History (preset governance timeline — champion changes over time)
- **UC-2.5:** Receive and Act on Drift Alert (evaluation-aware re-evaluate uses canonical dataset)
- **UC-2.7:** Manage Presets with Multi-Workload Support
