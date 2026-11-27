# Module: Preset — Implementation Status

## Overview

The Preset module target is **scenario-based presets**: users describe the application scenario, progressively add evidence, receive ranked matching models, select candidates, run evaluations, and promote final model selections per scenario. Presets are scoped to organization, optionally to team and project. The current implementation provides CRUD operations, model matching, cloning, and three-tier recommendations via the recommendation engine. It still uses a legacy requirement shape internally and does not yet persist full model-selection/final-model lifecycle state. Sharing (share with another team or make org-wide) is not implemented.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **List presets** — `GET /api/orgs/:orgId/presets` returns all presets accessible to the user (filterable by `teamId`); excludes superadmin-created presets for non-superadmins
- **Create preset** — `POST` with `name`, `requirements` (required), `teamId`, `projectId`, `description`, `visibility`; validates name uniqueness within scope (team or org), enforces tier limits (Free: 3, others: unlimited), audits
- **Get preset details** — `GET /api/orgs/:orgId/presets/:presetId` returns preset with matched models in real time (matches computed on each request)
- **Update preset** — `PUT` with `name`, `description`, `requirements`, `visibility`; validates name uniqueness, audits
- **Delete preset** — `DELETE` removes preset; audits
- **Re-match preset** — `GET /api/orgs/:orgId/presets/:presetId/match` returns matches against the current registry state (design: POST; implementation: GET)
- **Clone preset** — `POST /api/orgs/:orgId/presets/:presetId/clone` with `name` in body; creates new preset with same requirements and visibility; audits
- **Three-tier recommendations** — `GET /api/orgs/:orgId/presets/:presetId/recommendations` generates and returns Performance/Budget/Balanced tiers; `POST` selects a recommendation tier
- **Document structure** — `_id`, `organizationId`, `teamId`, `projectId`, `name`, `description`, `requirements`, `visibility`, `createdBy`, `createdAt`, `updatedAt`
- **Requirements schema (legacy implementation)** — `taskType`, `minPerformance`, `maxLatency`, `maxBudget`, `compliance`, `providers`, `deployment`, `minContextWindow`; target docs now frame the user-facing workflow as scenario + optional refinements, not separate Compliance/Deployment/Budget filter sections.
- **Matching logic** — Task type (capability mapping), performance (benchmarks), budget (per-request cost), compliance (HIPAA, GDPR, SOC2, data residency), provider preferences (preferred/excluded), deployment (type, regions), context window
- **Fit score** — Weighted criteria (taskType 25, performance 20, budget 15, compliance 15, contextWindow 10, providers 5, deployment 5, latency 5); models with fitScore > 0 returned, sorted by score
- **Tier limits** — `TIER_WORKSPACE_LIMITS`: Free 3, Team/Platform/Enterprise unlimited; enforced on create and clone
- **Permissions** — `preset.create`, `preset.read`, `preset.update`, `preset.delete` enforced on all routes; `evaluation.run` for recommendation selection
- **Audit logging** — `preset.create`, `preset.update`, `preset.delete` logged via AuditLogRepository
- **Superadmin visibility** — Presets created by superadmins are hidden from non-superadmin users in list and get

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/orgs/:orgId/presets` | Yes | preset.read | List presets (optional `?teamId=` filter) |
| POST | `/api/orgs/:orgId/presets` | Yes | preset.create | Create preset |
| GET | `/api/orgs/:orgId/presets/:presetId` | Yes | preset.read | Get preset details with matched models |
| PUT | `/api/orgs/:orgId/presets/:presetId` | Yes | preset.update | Update preset |
| DELETE | `/api/orgs/:orgId/presets/:presetId` | Yes | preset.delete | Delete preset |
| GET | `/api/orgs/:orgId/presets/:presetId/match` | Yes | preset.read | Re-match preset against registry (returns matches) |
| POST | `/api/orgs/:orgId/presets/:presetId/clone` | Yes | preset.create | Clone preset |
| GET | `/api/orgs/:orgId/presets/:presetId/recommendations` | Yes | preset.read | Get three-tier recommendations |
| POST | `/api/orgs/:orgId/presets/:presetId/recommendations` | Yes | evaluation.run | Select recommendation tier |

## Code Structure

| File | Purpose |
|------|---------|
| `apps/control-plane/src/lib/modules/presets/preset.schema.ts` | `PresetDocument`, `PresetRequirements`, `CreatePresetInput`, `UpdatePresetInput`, `PresetMatchResult`, `PresetMatchCriteria`, `TIER_WORKSPACE_LIMITS`, `TASK_TYPES`, error classes |
| `apps/control-plane/src/lib/modules/presets/preset.repository.ts` | `findByTeam`, `findByOrg`, `findAccessible`, `findById`, `findByNameInTeam`, `findByNameInOrg`, `create`, `update`, `delete`, `countByOrg` |
| `apps/control-plane/src/lib/modules/presets/preset.service.ts` | `createPreset`, `updatePreset`, `deletePreset`, `getPreset`, `listPresets`, `clonePreset`, `matchPresetToModels`; matching logic, tier limits, audit |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/[presetId].ts` | GET detail (with matches), PUT update, DELETE |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/[presetId]/clone.ts` | POST clone |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/[presetId]/match.ts` | GET re-match |
| `apps/control-plane/src/pages/api/orgs/[orgId]/presets/[presetId]/recommendations.ts` | GET recommendations, POST select tier |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|------|
| **Flow 2.1: Create and Manage a Scenario Preset** | Partially supported | Create preset with name, requirement shape, team/project; save; view recommendations; clone and edit. Target shortlist/final model fields and share with team or make org template are not implemented. |
| **Flow 2.2: Run Multi-Dimensional Model Analysis** | Partially supported | Preset matching returns ranked models with fit scores. Target behavior is scenario-based matching with optional refinements and model-selection-driven comparison. Dedicated analysis view (compare 2–10 models) is in the analysis module. |
| **Flow 2.3: Get Three-Tier Recommendations** | Supported | GET recommendations returns Performance/Budget/Balanced; POST selects tier; decision logged. |
| **UC-1.3: Create and Manage Scenario Presets** | Partially supported | CRUD, clone, match, recommendations. Scenario-first UX, model selection persistence, final model list, and share endpoint missing. |
| **UC-1.4: Run Multi-Dimensional Model Analysis** | Partially supported | Preset matching provides multi-dimensional criteria; analysis module provides comparison UI. |
| **UC-1.5: Get Three-Tier Recommendations** | Supported | Via recommendations endpoint |
| **UC-2.7: Manage Presets with Multi-Workload Support** | Supported | Task types support chat, code, embedding, vision, summarization, etc.; matching supports multiple workloads |

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|----------------|-----|
| **Scenario preset lifecycle: initial matches → model selection → evaluation → final model list** | CRUD + match + recommendations only | No persisted `shortlistedModelIds`, `finalModelSelections`, or evaluation candidate-source semantics on presets. |
| **POST `/api/orgs/:orgId/presets/:presetId/share`** | No share endpoint | Design: "Share a preset with another team or make it org-wide." No share API or service method. |
| **POST `/api/orgs/:orgId/presets/:presetId/match`** | GET `match.ts` | Design specifies POST for re-match. Implementation uses GET. Semantically re-match is idempotent; GET is acceptable but diverges from spec. |
| **Document structure: `sharing: { scope, sharedWith }`** | `visibility: "team" \| "org"` | Design: `sharing: { scope: "team" \| "org", sharedWith: [] }`. Implementation: `visibility` only. No `sharedWith` array for per-team sharing. |
| **Shared presets read-only for non-owning teams** | Not implemented | Design: "Shared presets are read-only for non-owning teams." No sharing concept, so no read-only enforcement. |
| **Auto-match on save** | Match on GET detail | Design: "When a preset is saved or updated, it is automatically matched against the registry to produce initial recommendations." Implementation: matches are computed on every GET detail and GET recommendations; not stored or cached. |
| **`compliancePolicies` collection** | Per-preset compliance only | Design: "`compliancePolicies` — Read: Org compliance policies filter non-compliant models." Implementation: uses preset-level `requirements.compliance` only; no org-level compliance policy filtering. |
| **Removed user-facing filter sections** | Legacy schema still exposes `maxBudget`, `compliance`, and `deployment` | UI/product docs should use scenario + optional refinements; code still needs schema migration or compatibility handling. |
| **Key files path: `preset/`** | `presets/` | Design: `apps/control-plane/src/lib/modules/preset/preset.schema.ts`. Implementation: `apps/control-plane/src/lib/modules/presets/` (plural). |
| **Latency matching** | Always passes | Design: `maxLatency: { p50, p95, p99 }`. Implementation: `matchesLatency` returns `true` always — "Latency data requires runtime benchmarks; always passes for registry matching." |
| **List filter by project** | `teamId` only | Design: "filterable by team/project". Implementation: GET list accepts `?teamId=` only; no `projectId` filter. |

## Integration Points

- **Model Registry** — `ModelRegistryRepository` used for `findModels`, `findProviders`, `findModelsByIds`, `findProvidersByIds`; matching evaluates models against preset requirements
- **Recommendation Engine** — `RecommendationService` uses `PresetService.getPreset` and `matchPresetToModels`; generates three-tier recommendations from matched models
- **Organization** — `resolveTenantContext` validates org; `organizations.plan` used for tier limits in `checkWorkspaceLimit`
- **Audit** — `PresetService` uses `AuditLogRepository` and `createAuditEntry` for `preset.create`, `preset.update`, `preset.delete`
- **RBAC** — `preset.create`, `preset.read`, `preset.update`, `preset.delete` enforced via `requirePermission` on all routes
- **Compliance** — No integration with `compliancePolicies` collection; org-level compliance policies are not applied during matching

## Enhancement Context

- **Share endpoint** — Implement `POST /api/orgs/:orgId/presets/:presetId/share` to support sharing with teams or making org-wide; add `sharedWith` or extend `visibility` semantics
- **Read-only shared presets** — When sharing is implemented, enforce read-only for non-owning teams on update/delete
- **Scenario lifecycle persistence** — Add model selection and final model selection fields to presets, with audit events for add/remove/promote actions.
- **Org compliance policies** — Integrate `compliancePolicies` collection as governed policy controls during matching; avoid reintroducing removed Compliance Requirements as a user-facing preset filter.
- **Match HTTP method** — Align with design: change match route to POST if design compliance is required
- **Latency matching** — When runtime benchmarks are available, implement `matchesLatency` using `maxLatency.p50`, `p95`, `p99`
- **Cached recommendations** — Design implies auto-match on save; consider caching match results or recommendations on create/update
- **List filter by project** — Add `?projectId=` query param to GET list to align with design ("filterable by team/project")
