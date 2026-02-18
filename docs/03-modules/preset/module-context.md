# Module: Preset

## Responsibility

Manages reusable requirement profiles (presets) that define what the user needs from an LLM — task type, performance thresholds, latency, budget, compliance, and provider preferences — and matches them against the model registry.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/presets` | List presets in the organization (filterable by team/project) |
| POST | `/api/orgs/:orgId/presets` | Create a new preset |
| GET | `/api/orgs/:orgId/presets/:presetId` | Get preset details with matched recommendations |
| PUT | `/api/orgs/:orgId/presets/:presetId` | Update preset requirements |
| DELETE | `/api/orgs/:orgId/presets/:presetId` | Delete a preset |
| POST | `/api/orgs/:orgId/presets/:presetId/match` | Re-match preset against the current registry state |
| POST | `/api/orgs/:orgId/presets/:presetId/clone` | Clone a preset (for modification) |
| POST | `/api/orgs/:orgId/presets/:presetId/share` | Share a preset with another team or make it org-wide |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `presets` | Read/Write | Saved requirement profiles |
| `models` | Read | Matched against during recommendation generation |
| `providers` | Read | Provider metadata for matching |
| `compliancePolicies` | Read | Org compliance policies filter non-compliant models |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Model Registry module | Matches preset requirements against available models |
| Recommendation Engine | Generates three-tier recommendations from matched models |
| Compliance module | Filters non-compliant models based on org policies |
| Organization module | Validates orgId and org-level settings |
| Audit module | Logs preset CRUD operations |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `preset.create` | Create a preset |
| `preset.read` | View preset details and recommendations |
| `preset.update` | Update preset requirements |
| `preset.delete` | Delete a preset |

## Invariants

- Presets are scoped to `organizationId`, optionally to `teamId` and `projectId`.
- Preset names must be unique within their scope (team or project).
- When a preset is saved or updated, it is automatically matched against the registry to produce initial recommendations.
- Presets can be shared across teams (subject to org policy). Shared presets are read-only for non-owning teams.
- Preset count is enforced by tier limits (Free: 3, others: unlimited).
- Compliance policies are applied during matching — non-compliant models are excluded unless explicitly overridden.

## Document Structure

```
{
  _id, organizationId, teamId, projectId,
  name, description,
  requirements: {
    taskType,
    minPerformance: {},
    maxLatency: { p50, p95, p99 },
    budgetCeiling,
    complianceCertifications: [],
    providerPreferences: { preferred: [], excluded: [] },
    deploymentConstraints: { regions: [], onPrem: boolean }
  },
  sharing: { scope: "team" | "org", sharedWith: [] },
  createdBy,
  createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `src/lib/modules/preset/preset.schema.ts` | Interfaces for Preset document and requirements shape |
| `src/lib/modules/preset/preset.repository.ts` | Data access for presets collection |
| `src/lib/modules/preset/preset.service.ts` | Preset CRUD, matching orchestration, sharing logic |
| `src/pages/api/orgs/[orgId]/presets/index.ts` | GET list, POST create |
| `src/pages/api/orgs/[orgId]/presets/[presetId]/index.ts` | GET detail, PUT update, DELETE |
| `src/pages/api/orgs/[orgId]/presets/[presetId]/match.ts` | POST re-match |
| `src/pages/api/orgs/[orgId]/presets/[presetId]/clone.ts` | POST clone |

## Application Use Cases

- **UC-1.3:** Create and Manage Presets
- **UC-1.4:** Run Multi-Dimensional Model Analysis
- **UC-1.5:** Get Three-Tier Recommendations
- **UC-2.7:** Manage Presets with Multi-Workload Support
