# Phase 3 MVP features discussion
_Exported on 2/23/2026 at 18:33:12 EST from Cursor (2.4.27)_

---

**User**

@phase-3-mvp-features.md (608-707) 

---

**Cursor**

This is a complex, multi-step task (schema, repository, service, API routes, and 3 Svelte components). Let me switch to plan mode first to design the implementation approach before diving in.

Let me gather context from the codebase to understand existing patterns before creating a plan.

Now let me check the billing tier limits pattern and the existing permissions setup.

Good — permissions and audit actions for datasets are already registered. Let me check a few more patterns for the billing tier check.

Now let me check the audit helper pattern used across services.

I now have a thorough understanding of all the patterns. Let me also quickly check the task prompt's discrepancy between the document structure in `module-context.md` and what the task prompt specifies, since they differ significantly.

I now have a comprehensive understanding of the codebase patterns and all the context needed. There's one design point I want to flag before creating the plan.

Great approach. That gives us clean separation between dataset metadata and version data, avoids the 16MB document limit, and preserves full version history. Let me finalize the plan.

---

**User**

Implement the plan as specified, it is attached for your reference. Do NOT edit the plan file itself.

To-do's from the plan have already been created. Do not create them again. Mark them as in_progress as you work, starting with the first one. Don't stop until you have completed all the to-dos.

---

**Cursor**

Let me start by reading the key reference files I need to follow patterns precisely.

Now let me read the API route and Astro page patterns.

Now let me also check the PresetManager Svelte component and the presets Astro page for the frontend patterns.

Now I have all the patterns I need. Let me also check an existing `[id]` API route pattern.

I now have complete context on all patterns. Let me start implementing. First, the schema file.

Now the API routes. Let me create the directory structure and all three route files.

Backend is done. Now let me move to the frontend files.

Now let me create the Svelte components. First, the component directory.

All 10 files are created. Let me now check for linter errors across all the new files.

These are Svelte 5 warnings about capturing initial prop values into `$state` - the same pattern used in `PresetEditor.svelte` with `// svelte-ignore state_referenced_locally`. Let me add the ignore comments.

All linter errors are resolved. Let me now verify the build compiles cleanly.

The only TypeScript errors are pre-existing ones in `src/test/modules/audit/audit.test.ts` - nothing related to my changes. Let me verify by checking specifically for errors in the new files.

Zero TypeScript errors in the new files. Let me mark the final todo as complete.

All 10 files are implemented. Here's a summary of what was built:

## Backend (6 files)

**Module layer** (`src/lib/modules/golden-datasets/`):
- **`golden-dataset.schema.ts`** — Two collection constants (`goldenDatasets`, `goldenDatasetVersions`), document interfaces for datasets and versions, `GoldenDatasetSample` type, version ref type, input types, tier limits (count + storage per plan), and 6 error classes
- **`golden-dataset.repository.ts`** — Org-scoped repository class with dataset CRUD (`findByTeam`, `findByProject`, `findAll`, `findById`, `findByNameInTeam`, `create`, `update`, `delete`, `countByOrg`, `totalStorageMb`, `pushVersion`) and version document methods (`createVersion`, `getVersion`, `getVersionByNumber`, `getVersionSamples` with `$slice` pagination, `deleteVersionsByDataset`)
- **`golden-dataset.service.ts`** — Business logic: `createDataset` (validates name uniqueness, tier limit, storage limit, creates dataset + version, audit log), `listDatasets`, `getDataset`, `getVersionSamples` (paginated), `createVersion` (increments version, checks storage), `updateDataset` (name/description), `deleteDataset` (checks evaluation references). Includes static `parseSamples` for JSON arrays and CSV (with proper quoted-field parsing), `computeMetadata`, and `estimateStorageMb`

**API routes** (`src/pages/api/orgs/[orgId]/datasets/`):
- **`index.ts`** — GET (list with optional `?teamId`/`?projectId` filters), POST (create with JSON body)
- **`[datasetId]/index.ts`** — GET (detail), PUT (update metadata), DELETE (with in-use check)
- **`[datasetId]/versions.ts`** — GET (paginated samples with `?version=N&skip=0&limit=50`), POST (upload new version)

All routes follow the existing middleware chain (`requireAuth` -> `resolveTenantContext` -> `requirePermission`) using the already-registered `dataset.*` permissions and `dataset.*` audit actions.

## Frontend (4 files)

- **`src/pages/app/datasets.astro`** — Auth-protected page following the presets.astro pattern, passes permission flags and teams list
- **`DatasetManager.svelte`** — Card grid listing datasets (name, version, sample count, size, format badge, team, date), upload button, empty state, loading skeletons, delete confirmation modal
- **`DatasetUploader.svelte`** — Drag-and-drop file zone (accepts .json/.csv), client-side parsing with validation, 5-sample preview table, name/description/team fields (hidden in version-upload mode), upload with error handling
- **`DatasetViewer.svelte`** — Dataset detail with metadata cards, inline edit for name/description, version history list, version selector dropdown, paginated sample browser (50 per page), "Add Version" button

