# Phase 3 MVP features discussion
_Exported on 2/23/2026 at 12:14:16 EST from Cursor (2.4.27)_

---

**User**

@phase-3-mvp-features.md (1-29) @phase-3-mvp-features.md (339-443) 

---

**Cursor**

I'll start by reading all the context files referenced in the task to understand the codebase patterns before planning.

Now let me explore the existing codebase to understand the patterns in practice.

Let me read the key reference files I need to follow exactly.

Let me check the audit schema for action types and existing permissions.

Good — the preset module is completely new. The audit actions are already defined. Let me check for existing permissions and the tasks folder.

I now have a thorough understanding of all codebase patterns. This is a well-defined task with clear specs. Let me write the plan and start implementing.

Now let me implement. Starting with the schema.

Now the service — the core of the module with the matching algorithm.

Now let me create the API routes. I'll create all four in parallel.

Let me fix the unused import in the presets index route.

Now let me create the frontend. First the Astro page and the AppLayout nav update.

Now let me add the Presets nav item to the AppLayout.

Now the main Svelte components. Let me create them in parallel.

Now the PresetEditor component.

Now the PresetMatchResults component.

Now let me verify with `astro check` and lint check.

The error is in `[presetId].ts` — the import paths are one level too deep. Let me fix them.

Now let me run `astro check` again to confirm the fix.

All 7 remaining errors are pre-existing in `audit.test.ts` — none are from my new code. Let me also check lints on my new files.

Let me fix the linter issues. First the errors in PresetManager.

Now fix the `null` vs `undefined` issue for the preset prop.

The issue is that `selectedPreset` can be `null` but `openEditor` expects `Preset | undefined`. Let me fix the `openEditor` call and the function signature.

Now fix the PresetEditor warnings. The issue is that `$state` initializers capture the initial prop value. In Svelte 5, the correct pattern for form state derived from a potentially-changing prop is to use the initial prop value but be explicit about it not being reactive.

I'll fix the PresetEditor to avoid the "state_referenced_locally" warnings by extracting initial values into a snapshot.

Now fix the a11y label warning in PresetManager for the clone modal.

Now let me re-check lints.

The PresetManager errors are fixed. The PresetEditor warnings are all about the intentional pattern of initializing form state from props (one-time capture is correct for form fields). Let me suppress them cleanly.

All lint errors and warnings are resolved. Let me now update the todo.md and verify the build.

All 7 remaining errors are pre-existing in test files. Zero new errors from the preset module. Let me now update `tasks/todo.md`.

Task 3.5 — Preset Module is complete. Here's a summary of everything built:

## Backend (3 files)

**`src/lib/modules/presets/preset.schema.ts`** — Interfaces for `PresetDocument` with full requirement shape (task type, performance thresholds, latency, budget, compliance, provider preferences, deployment constraints), input types, error classes, tier limits (free: 3, team+: unlimited), and task type constants.

**`src/lib/modules/presets/preset.repository.ts`** — Org-scoped repository with `findByTeam`, `findByOrg`, `findAccessible` (team presets + org-visible), `findById`, `findByNameInTeam`, `create`, `update`, `delete`, and `countByOrg`.

**`src/lib/modules/presets/preset.service.ts`** — Business logic with:
- CRUD with name uniqueness validation and tier limit enforcement
- `matchPresetToModels()` — weighted scoring algorithm that evaluates each model against preset requirements across 8 dimensions (task type 25%, performance 20%, budget 15%, compliance 15%, context window 10%, providers 5%, deployment 5%, latency 5%)
- `clonePreset()` — duplicates a preset with a new name
- Audit logging for all mutations

## API Routes (4 files)

| Route | Methods | Purpose |
|---|---|---|
| `/api/orgs/[orgId]/presets/` | GET, POST | List presets (filterable by team), create preset |
| `/api/orgs/[orgId]/presets/[presetId]` | GET, PUT, DELETE | Detail + matched models, update, delete |
| `/api/orgs/[orgId]/presets/[presetId]/match` | GET | Re-run matching algorithm |
| `/api/orgs/[orgId]/presets/[presetId]/clone` | POST | Clone preset with new name |

## Frontend (4 files)

**`src/pages/app/presets.astro`** — Auth-protected page with team data injection.

**`PresetManager.svelte`** — Orchestrates list/detail/editor views. Card grid for presets showing task type, compliance badges, context window. Detail view with requirements summary. Delete and clone modals.

**`PresetEditor.svelte`** — Multi-section form: basic info, task type selector (pill buttons), performance thresholds, budget constraints, compliance checkboxes, provider preferences, deployment constraints. Live match count preview for existing presets.

**`PresetMatchResults.svelte`** — Displays ranked model matches split into full matches (100%) and partial matches. Shows fit score, pricing, context window, and highlights unmet criteria for partial matches. Sortable by fit score, price, or context window.

**`AppLayout.astro`** — Added "Presets" nav item with adjustable-sliders icon.

## Verification

- `astro check`: 0 new errors (7 pre-existing in test files)
- All linter errors resolved
- Uses existing RBAC permissions (`preset.create/read/update/delete`) and audit actions (`preset.create/update/delete`)

