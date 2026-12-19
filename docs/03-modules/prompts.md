# Module: Prompts

## Purpose

Each project keeps its own named, versioned prompts. A prompt is text used when someone tries one
registry model, starts a Quick Compare, or picks the prompt a benchmark runs. It is not a run: quick
prompt runs stay in `quickPrompts` and match jobs in `quickCompares`.

## What it does

- Create, list, edit, duplicate and delete a project's prompts.
- Versions the body: an edit that changes the body appends a new immutable version; a name or
  description edit does not. Runs, project pins and benchmarks point at a version, so the text they
  used never changes under them. New text is saved only if the prompt is still at the version the edit
  started from (`baseVersion`), otherwise `VERSION_CONFLICT`; two saves never share a number.
- Fills `{{slot}}` variables (`renderPromptTemplate` in `lib/prompt-template-render.ts`).
- Records provenance on runs: `promptTemplateId`, `promptTemplateVersion`, `promptTemplateEdited`
  (the sent text differs from that version) and `promptVariables` (`resolveForRun`).
- Refuses to delete a prompt that is a project's default (`pinnedPrompt`) or the `promptChoice` of a
  live benchmark (`PromptPinnedError`). Past runs keep their own copy of the text.

UI: Settings → Prompts (`pages/app/projects/[projectId]/prompts/index.astro`), with
`pages/app/projects/[projectId]/prompts/new.astro` and `pages/app/projects/[projectId]/prompts/[promptId].astro`. The default prompt pre-fills new benchmarks and
Quick Compares; each benchmark keeps its own choice.

## Access

- Read and use: anyone who can open the project (`findAccessibleProject`) and has `prompt.read`.
  Hidden prompts return 404. A run refuses a prompt from a different project.
- Create and duplicate: `prompt.create`. Edit: `prompt.update`. Delete: `prompt.delete`.
- Edit and delete are limited to the prompt's creator, unless the caller has `org.manage`.
- Write ban: a caller with an organization-scoped `viewer` membership cannot create, edit, duplicate or
  delete, even if a team role grants the permission (every viewer also gets a `team_member` membership
  on General). Callers with `org.manage` are exempt.
- `GET .../prompt-templates/access` returns `{ canRead, canCreate, canManageOrg }` with the ban applied.

Audit actions: `prompt.create`, `prompt.update`, `prompt.delete`.

## Data

`promptTemplates` (`lib/modules/prompts/prompt.schema.ts`):

```
{ _id, organizationId, projectId, name (1-80), description (0-280) | null,
  body (current text), version (current number, from 1),
  versions: [{ version, body, createdBy, createdAt }],
  createdBy, createdAt, updatedAt }
```

- Body limit is `QUICK_PROMPT_MAX_CHARS`. Bodies are trimmed; empty is rejected.
- Names are unique per project, ignoring case: unique index `promptTemplates_project_name` on
  `{ organizationId, projectId, name }` (`ensurePromptTemplateIndexes`, migration
  `lib/db/migrations/025-prompt-templates.ts`). Duplicate names it `{name} copy`, then `copy 2`
  through `copy 20`.

## Routes

Folder: `pages/api/orgs/[orgId]/prompt-templates/`.

| Method | Route | Permission |
| --- | --- | --- |
| GET | `/prompt-templates?projectId=&mine=&q=&limit=&offset=` | `prompt.read` (max 50, items carry `canEdit`) |
| POST | `/prompt-templates` | `prompt.create` |
| GET, PUT, DELETE | `/prompt-templates/[promptId]` | `prompt.read`, `prompt.update`, `prompt.delete` |
| POST | `/prompt-templates/[promptId]/duplicate` | `prompt.create` |
| GET | `/prompt-templates/[promptId]/versions/[version]` | `prompt.read` |
| GET | `/prompt-templates/[promptId]/usage` | `prompt.read` (projects that start from it and benchmarks that send it, with version) |
| GET | `/prompt-templates/access` | Any member |

The project default is set with `PUT/DELETE /api/orgs/[orgId]/projects/[projectId]/prompt-pin`
(see [project](project.md)); only the project's own prompts are accepted.

## Code map

| File | Role |
| --- | --- |
| `lib/modules/prompts/prompt.schema.ts` | Document, limits, errors |
| `lib/modules/prompts/prompt.repository.ts` | Data access, version append, indexes |
| `lib/modules/prompts/prompt.service.ts` | Access rules, write ban, versions, delete guard, `resolveForRun`, provenance |
| `lib/modules/prompts/prompt-http.ts` | Route auth helper and error mapping |
| `lib/modules/prompts/prompt-page-access.ts` | Page-level read/create flags |

Callers: `lib/features/quick-compare/workflows/quick-compare/quick-compare.service.ts`,
`lib/modules/quick-prompt/quick-prompt.service.ts`, `lib/features/benchmarks/workflows/runs/benchmark.service.ts`.

## Not built

- Folders, tags, comments.
- Sharing a prompt outside its project.
