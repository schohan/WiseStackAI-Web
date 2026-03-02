# Phase 3 MVP features discussion
_Exported on 2/23/2026 at 18:03:40 EST from Cursor (2.4.27)_

---

**User**

@phase-3-mvp-features.md (1-32) @phase-3-mvp-features.md (445-520) 

---

**Cursor**

This is a non-trivial task with multiple backend and frontend components to build. Let me switch to plan mode to design the approach before implementing.

Let me gather context from the codebase first to understand existing patterns and dependencies.

Now let me read the key files directly to get exact contents for the plan.

Let me also check the tenant context resolution and API route patterns for org-scoped endpoints.

I now have thorough understanding of the codebase patterns. Let me create the plan.

---

**User**

Implement the plan as specified, it is attached for your reference. Do NOT edit the plan file itself.

To-do's from the plan have already been created. Do not create them again. Mark them as in_progress as you work, starting with the first one. Don't stop until you have completed all the to-dos.

---

**Cursor**

Starting with step 1 -- adding latency to the model schema.

Now creating the analysis schema file.

Now creating the analysis service. Let me check the `ModelRegistryRepository` to understand available methods.

Good, I see `findModelsByIds` and `findProvidersByIds` are the key methods. Now let me also update the repository to handle the new `latency` field in create/update operations.

Now creating the analysis service.

Now creating the API route. Let me create the directory structure and the route file.

Now creating the compare Astro page. Let me reference the presets.astro pattern.

Now creating the two Svelte 5 components. Let me first create the directory and then write both components.

Now creating the ComparisonTable component -- the core reusable comparison table.

Now let me check for linter errors across all the files I created/modified.

Clean. Let me also verify the `ComparisonTable.svelte` has no unused function that might trigger a warning.

The `getModelValue` function isn't being used in the template. Let me remove it to keep things clean.

All clean. Let me now verify the complete set of files is consistent by doing a quick TypeScript check.

The 8 errors shown seem to be from test files, not from my new code. Let me verify there are no errors in my files specifically.

The permission string `model.read` isn't valid. Let me find the valid permission strings.

I see -- the valid permission is `model.browse`, not `model.read`. Let me fix the API route.

Let me verify the fix.

No errors from my files. The exit code 1 is from pre-existing test file errors. Let me confirm that with a final broader check.

All 7 errors (now 7, not 8) are pre-existing in `audit.test.ts` -- none are from my changes. My code is clean.

All 7 todos are complete. Here's a summary of what was built:

**Files modified (2):**
- `src/lib/modules/model-registry/model-registry.schema.ts` -- added `ModelLatency` interface and optional `latency` field to `ModelDocument`, `CreateModelInput`, `UpdateModelInput`
- `src/lib/modules/model-registry/model-registry.repository.ts` -- added `latency` to create/update operations

**Files created (5):**
- `src/lib/modules/analysis/analysis.schema.ts` -- all TypeScript types for the comparison result (`ComparisonResult`, `ComparisonModel`, dimension interfaces for performance/cost/compliance/latency, `AnalysisValidationError`)
- `src/lib/modules/analysis/analysis.service.ts` -- `AnalysisService.compareModels()` that computes normalized performance scores, cost projections at 4 volume levels, compliance boolean matrix, and latency data. Supports optional `presetId` to merge in preset-matched models
- `src/pages/api/orgs/[orgId]/analysis/compare.ts` -- POST endpoint with auth, tenant context resolution, `model.browse` permission check, input validation (2-10 model IDs), and structured error responses
- `src/pages/app/compare.astro` -- Auth-protected page rendering `CompareView` as Svelte island
- `src/components/analysis/CompareView.svelte` -- Full comparison workflow: model search/select (2-10), optional preset selector, comparison trigger, dimension visibility toggles, column sort, and back/forward navigation
- `src/components/analysis/ComparisonTable.svelte` -- Reusable table with sticky left column, collapsible dimension sections (Performance with bar charts, Cost with input/output breakdown, Compliance with check/cross icons, Latency), color-coded values (green/amber/red relative ranking), sortable column headers, and horizontal scroll

All code passes type checking with zero new errors, uses Svelte 5 runes exclusively, and follows the existing codebase patterns for services, repositories, API routes, and Astro pages.

