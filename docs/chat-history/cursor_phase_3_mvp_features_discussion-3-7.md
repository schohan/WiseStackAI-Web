# Phase 3 MVP features discussion
_Exported on 2/23/2026 at 18:15:40 EST from Cursor (2.4.27)_

---

**User**

@phase-3-mvp-features.md (521-606) 

---

**Cursor**

This is a substantial task — implementing the Three-Tier Recommendation Engine (UC-1.5) across schema, engine, service, API, and frontend components. Per the workspace rules, let me enter plan mode first to design the approach before building.

Let me gather all the context files referenced in the task to understand existing patterns and dependencies.

Good, I have a solid understanding of the architecture and patterns. Let me read the actual schema files to get precise types for the recommendation engine's dependencies.

Let me check a couple more files to nail down the service and audit patterns.

Let me also check the audit helper and an API route pattern for the exact middleware flow.

Let me check the audit schema for available action types and the existing Svelte component patterns for the frontend.

Let me check the existing compare page and the middleware module for imports.

Let me check what permissions exist to understand what to register for recommendations.

I now have a thorough understanding of every pattern, dependency, and convention needed. Let me create the plan.

---

**User**

Implement the plan as specified, it is attached for your reference. Do NOT edit the plan file itself.

To-do's from the plan have already been created. Do not create them again. Mark them as in_progress as you work, starting with the first one. Don't stop until you have completed all the to-dos.

---

**Cursor**

Let me start implementing. I'll begin with the schema, then work through each layer.

Now the engine — the core deterministic logic.

Now let me update the audit schema before the service, since the service depends on the new audit actions.

Now the service.

Let me check the directory structure for the API route path.

Good, the directory exists. Let me check an existing route in that folder for the correct import path depth.

Now I have the exact import path depth. Let me create the recommendations API route.

Now let me verify `parseUserId` exists and returns an ObjectId.

`parseUserId` returns `ObjectId | Response`, so I need to handle the Response case. Let me fix the API route.

Now the frontend components. Let me first look at how `ComparisonTable.svelte` is structured for style reference.

Let me check the existing CSS component classes to use them properly.

Good. Now let me create the `RecommendationCard.svelte` component.

Now let me run `astro check` and lint the new files.

All 7 errors are pre-existing in test files (`audit.test.ts`) — none in any of my new files. Let me also run the linter on my new files specifically.

Clean across all new and modified files. Let me verify the complete set of files created.

All 10 todos are complete. Here's a summary of everything that was built:

**Backend (4 files created, 1 modified)**

- `src/lib/modules/recommendation-engine/recommendation.schema.ts` -- Types for `Recommendation`, `RecommendationSetDocument`, `RecommendationTier`, input types, and error classes
- `src/lib/modules/recommendation-engine/recommendation.engine.ts` -- Pure, deterministic engine with three tier selectors:
  - **Performance**: highest aggregate benchmark score among models meeting hard constraints
  - **Budget**: cheapest model meeting minimum performance thresholds
  - **Balanced**: best performance-per-dollar ratio
  - Includes rationale generation and edge case handling (0/1 qualifying models)
- `src/lib/modules/recommendation-engine/recommendation.repository.ts` -- MongoDB repository with `findByPresetId`, `upsertByPresetId`, and `updateSelection`
- `src/lib/modules/recommendation-engine/recommendation.service.ts` -- Orchestrates `PresetService.matchPresetToModels()` -> loads full `ModelDocument[]` -> runs engine -> persists -> audit logs
- `src/lib/modules/audit/audit.schema.ts` -- Added `recommendation.generate` and `recommendation.select` audit actions

**API Route (1 file)**

- `src/pages/api/orgs/[orgId]/presets/[presetId]/recommendations.ts` -- GET (generate, requires `preset.read`) and POST (select tier, requires `evaluation.run`)

**Frontend (3 files)**

- `src/components/recommendations/RecommendationCard.svelte` -- Tier-colored card with model info, projected cost, benchmark score bars, compliance badges, latency estimates, rationale, and select button
- `src/components/recommendations/RecommendationView.svelte` -- Three-column responsive layout with loading skeletons, empty state with constraint explanation, selection confirmation modal with optional reason input, and selection status banner
- `src/pages/app/recommendations.astro` -- Auth-guarded page reading `presetId` from query params, rendering `RecommendationView` as a Svelte island

`astro check` passes with zero new errors, and all new files have zero lint issues.

