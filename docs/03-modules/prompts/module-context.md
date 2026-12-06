# Module: Prompts

> **Changed 2026-12-02 (phase 1c):** prompts belong to one project. The organization library (`/app/prompts`), the `private | team | org` visibility and team sharing are gone. Sections below "Editor" that mention the library, sharing chips or visibility describe the old design.

## Responsibility

Each project keeps its own prompts. A prompt is a **named piece of text** used when someone tries one registry model, starts a Quick Compare, or chooses the prompt a benchmark runs. It is not a run: quick prompt runs stay in `quickPrompts` and match jobs stay in `quickCompares`.

**UC-1.14.** Shipped. Code lives in `apps/control-plane/src/lib/modules/prompts/`.

## What the user sees first

Inside a project, the **Prompt** stage (`/app/projects/:projectId/prompt`) lists the project's prompts and its default prompt, which pre-fills new benchmarks and Quick Compares. Each benchmark keeps its own choice (`promptChoice`). A prompt can't be deleted while it is a project's default or a live benchmark's choice. There is no sidebar item.

Routes:

- List and set the default: `/app/projects/:projectId/prompt`
- Create: `/app/projects/:projectId/prompts/new`
- Editor: `/app/projects/:projectId/prompts/:promptId`

## Prompt document

Collection `promptTemplates`. Tenant-scoped (`organizationId` on every query).

| Field | Rule |
| --- | --- |
| `projectId` | Required. The project that owns the prompt. |
| `name` | Required. 1–80 characters. Trimmed. Unique inside the project, ignoring case. |
| `body` | Required. 1–8,000 characters (`QUICK_PROMPT_MAX_CHARS`). May contain `{{slot}}` variables. |
| `description` | Optional. 0–280 characters. One line on when to use it. Not inserted into a run. |
| `createdBy` | User id. |
| `createdAt` / `updatedAt` | Set by the server. |

Name uniqueness uses one unique index, `promptTemplates_project_name` on `{ organizationId, projectId, name }` with collation `{ locale: "en", strength: 2 }`. `ensurePromptTemplateIndexes` drops the three legacy per-visibility indexes. A duplicate key (Mongo 11000) becomes: `A prompt named "{name}" already exists in this project.`

`Duplicate` copies into the same project. It inserts `{original} copy` and on 11000 retries `copy 2` through `copy 20`.

## Access

- Read and use: anyone who can open the project (`findAccessibleProject`). A private project is visible only to its creator; a project created by a superadmin is hidden from non-superadmins. A hidden prompt returns 404.
- Edit and delete: the creator, or anyone with `org.manage`, unless the caller is write-banned (an organization `viewer`).
- A run (`resolveForRun`) rejects a prompt that belongs to a different project than the run.

## Editor

Create and edit use the same form. `max-w-3xl`, stacked, same field classes as the Quick Compare prompt box (`form` controls already used there: bordered `text-sm` textarea).

1. Name. Label `Name`. Placeholder `e.g. Support refund policy`.
2. Body. Label `Prompt`. Textarea, 8 rows. Placeholder `The text you want to run.` Live count `{n} / 8,000` in `text-xs`. Over the cap, the count turns danger and Save stays disabled. Message: `8,000 character limit.`
3. Description. Label `When to use this (optional)`. Placeholder `Short note for teammates. Not sent to the model.`
4. Sharing. Label `Sharing`. The three collection labels above.

Actions: `Save` (`btn btn--primary`) and `Cancel` (back to the list). Delete sits alone under the form as a text button `Delete prompt`, only on edit, only if the user may delete. Confirm: `Delete "{name}"? Runs that already used it keep their text.`

Save failure uses `role="alert"` under the actions. Name conflict uses the conflict sentence on the name field.

Leaving with unsaved edits (Cancel, column link, back) asks: `Discard unsaved changes to this prompt?` Buttons: `Discard`, `Keep editing`.

A 47-character name is a normal name. The field allows 80. The list truncates; the editor shows the full string.

### Read-only view

Opened when the current user is not the creator and is not an org admin. Same URL as the editor.

What they see, in order:

1. The prompt name as the title.
2. One line: `Shared with your team. You can read this. Duplicate it to make your own copy.` For an org prompt, the first clause is `Shared with your organization.` For a private prompt they can somehow open, they should not get here (private prompts return 404 to anyone except the creator).
3. Sharing word: `Team` or `Organization`.
4. The full body, in a read-only textarea, 8 rows, scroll inside the field if it is longer. Not truncated at 80 characters.
5. Description, if it exists, under the label `When to use this`.

Actions: `Duplicate` (`btn btn--primary`) and `Back` (returns to the list). Save and Delete are absent. Fields are not editable. There is no "Use in Quick Compare" button on this page. Using a prompt happens from Try this model and from the new-match form.

`Duplicate` calls `POST .../duplicate`. The copy is private, owned by the caller, body and description copied, `presetId` set to the workspace they are in. Name is `{original} copy`, cut so the whole name stays within 80 characters. If that insert hits a duplicate key, retry `{original} copy 2`, then 3, through `copy 20`, then return the conflict sentence. Do not check the name first. The button reads `Duplicating…` and is disabled while the request runs. On success, open the editor for the new copy (they own it) and show one line above the form: `Duplicated from {original name}.` On failure, stay on the read-only view and show `Couldn't duplicate this prompt.`

Someone without `prompt.create` does not see `Duplicate`. The line ends at `You can read this prompt.`

## Journey

| Step | User does | User feels | What the screen does |
| --- | --- | --- | --- |
| 1 | Opens Prompts | Oriented. This is a library, not a run. | Title, New prompt, then In this workspace, then Shared with you. |
| 2 | Workspace has none yet, team has some | Relieved the team copy is already there. | Quiet line in the first group. Shared rows immediately below. |
| 3 | Opens a teammate's prompt | Clear they must not overwrite the original. | Read-only view. Duplicate is the primary action. |
| 4 | Duplicates | Now it's theirs to change. | Editor of the private copy, in this workspace. |
| 5 | Starts a match or tries one model | The text is one click away. They are not retyping. | Use a saved prompt. Confirm only if the box already has text. |
| 6 | Runs it | The run is paid. The library is not. | Run prompt or Run match stays the primary button. From {name} sits under the label. |
| 7 | Edits the template later | Past runs stay honest. | Match and quick-prompt records keep the snapshot. |

First five seconds: the column says Prompts, the page says New prompt, the first group is this workspace. Five minutes: search, duplicate, insert, run. Five years: the original shared prompt is still the team's, because other people got a copy instead of a silent edit.

## Using a prompt

Two surfaces. Same picker component. Benchmarks do not get it. A benchmark runs a dataset, not this text.

### Picker

Control label next to the Prompt label: `Use a saved prompt` (text button, not the primary action). The textarea stays the thing you type into. The picker is optional.

Opens a dialog (`role="dialog"`, `aria-modal="true"`, title `Use a saved prompt`). On viewports under `lg`, the dialog is full screen. On `lg` and up, it is a panel `max-w-lg`.

Contents:

- Search, autofocused.
- Rows: name, sharing word, team name when it is a team prompt (`Team · Support`), first 80 characters of body. 44px minimum. Arrow keys move, Enter inserts, Escape closes. The picker is one list of every prompt the user can read, including every private prompt they own, ordered by `updatedAt` descending. It does not repeat the two workspace groups. Search is the way you find a prompt here.
- Focus returns to `Use a saved prompt`.

Insert copies `body` into the textarea and remembers `promptTemplateId`.

If the textarea already has non-empty text, ask before replacing: `Replace the prompt you typed with "{name}"?` Buttons: `Replace`, `Cancel`. Do not wipe typed text silently.

After insert, a line under the label: `From {name}`. If the user edits the textarea, the line becomes `Edited from {name}`. A `Clear` control removes the line and the id. Clearing does not empty the textarea.

Picker empty: `No saved prompts yet.` Action: `New prompt`, which opens the create form in the dialog (name, body prefilled from the current textarea, sharing). Save inserts the new prompt and closes. Cancel returns to the list.

Picker load error: `Couldn't load prompts.` and `Retry`.

### Quick Compare

On the new-match form, the picker sits on the Prompt field only. The Context field is unchanged and is never filled from a prompt. A template is the prompt, not the retrieved context.

Submit sends the textarea text plus optional `promptTemplateId`. The match document stores the text and the id. It does not store the prompt name. Later edits to the template do not change the match text.

On submit, load the prompt with the read check. An omitted id means a normal run with no provenance. A present id that is missing or unreadable rejects the submit with 404 and does not start the run. Compare the trimmed textarea to the trimmed template body and store `promptTemplateEdited` on the run. Do not copy `name` onto `quickCompares` or `quickPrompts`.

Template `body` is trimmed on create and update. Empty after trim is rejected.

On the result page, resolve the name with the same read check for the viewer. If they cannot read it, the line is `From a prompt you can't access`. If the row is gone, `From a deleted prompt`. If `promptTemplateEdited` is true, the line is `Edited from {name}`. If it is false, `From {name}`. Do not compare the stored text to the live body. A later edit of the template must not change the label.

Results: if `promptTemplateId` is set and the stored text still equals the template body, show `From {name}` under the prompt. If the text differs, show `Edited from {name}`. If the template was deleted, show `From a deleted prompt`. If it still exists but the viewer can no longer read it, show `From a prompt you can't access`. The line is text, not a link. The match text remains.

`Save prompt` (text button) appears when the textarea is non-empty. Dialog fields: name (prefilled from the first line, trimmed, cut at 60 characters), sharing (default private), description optional. `presetId` is this workspace. After save, the form shows `From {name}`.

### Registry — Try this model

`ModelQuickPrompt` on the model detail page gets the same picker and the same `Save prompt` button. There is no workspace, so `presetId` is null. The prompt still shows under **Mine** in every workspace for the creator, and in pickers everywhere they can read it.

`POST` quick prompt accepts optional `promptTemplateId`. The run record stores it. The result block uses the same provenance lines as match results, including deleted and unreadable templates. The run still sends the textarea text, not a live link.

Saving or inserting does not start the run. `Run prompt` stays the primary button.

## Permissions and audit

| Permission | Who gets it in the seed | Allows |
| --- | --- | --- |
| `prompt.read` | org admin, team admin, team member, viewer | List and open prompts they are allowed to see |
| `prompt.create` | org admin, team admin, team member | Create |
| `prompt.update` | org admin, team admin, team member | Edit or delete **own** prompts. Org admin may edit or delete any prompt in the org |
| `prompt.delete` | same as update | Delete, same actor rules as update |

Viewer can insert a prompt they can read. Viewer cannot create or save.

That write ban has to be explicit. `ensureOrgMembersOnGeneralTeam` gives every viewer a `team_member` membership on General, and `permissionKeysForUser` unions every active membership. Seeding `prompt.create` only on `team_member` would still let a viewer create. If the caller has an active organization-scoped `viewer` membership, `prompt.create`, `prompt.update`, and `prompt.delete` are refused even when a team role grants them. The API returns 403. The page hides `New prompt`, `Save`, and `Duplicate`. Insert stays available, because it only needs `prompt.read`. A caller with `org.manage` is not refused: an organization admin can still edit every prompt, including one left over from a viewer membership. This deny does not change Quick Compare or Benchmarks.

`apps/control-plane/src/test/modules/rbac/rbac.schema.test.ts` expects exactly 49 keys and an `EXPECTED_PERMISSION_KEYS` list. Add the four `prompt.*` keys to that list and change the length assertion to 53 in the same change as `rbac.schema.ts`. Migration 025 is what grants those keys on a database that already ran.

Audit actions: `prompt.create`, `prompt.update`, `prompt.delete`. 

## API

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| GET | `/api/orgs/:orgId/prompt-templates` | `prompt.read` | List one project's prompts. Query: `projectId` (required), `mine=1`, `q`, `limit` (max 50), `offset`. Response: `{ items, total }`. Each item includes `canEdit`. |
| POST | `/api/orgs/:orgId/prompt-templates` | `prompt.create` | Create. Body: `projectId`, `name`, `body`, `description?` |
| GET | `/api/orgs/:orgId/prompt-templates/:promptId` | `prompt.read` | Get one, if visible |
| PUT | `/api/orgs/:orgId/prompt-templates/:promptId` | `prompt.update` | Update, if actor may edit |
| DELETE | `/api/orgs/:orgId/prompt-templates/:promptId` | `prompt.delete` | Delete, if actor may delete |
| POST | `/api/orgs/:orgId/prompt-templates/:promptId/duplicate` | `prompt.create` | Copy in the same project, owned by the caller. No body. |

Hidden prompts return 404, not 403, so existence does not leak.

Read check, used by list, get, duplicate, and the insert picker. Do not call `canAccessModelCollection`. That helper returns true for every non-private collection (`apps/control-plane/src/lib/features/model-collections/workflows/collections/collection-access.ts`), which would show a team prompt to the whole org.

| Visibility | Readable when |
| --- | --- |
| `private` | `createdBy` is the caller |
| `team` | Caller has a membership on `teamId` |
| `org` | Caller is in the organization (the route already requires that) |

Callers with `org.manage` are the exception. They can list and open every prompt in the organization, including other people’s private prompts, and they can edit or delete those prompts. The read-only view does not apply to them. When they open someone else’s private prompt, the editor shows one line: `Private to its creator. You can edit this because you manage the organization.`

Everyone else uses the table above. The list query is one `$or` of those three, plus the `org.manage` bypass. It is not “the active team only.” Load the caller’s team ids once per request and pass them into that `$or`. Do not query memberships once per row. Result pages resolve a name with one `find` by id.

If team memberships cannot be loaded, do not treat every team prompt as visible. Return the caller’s private prompts and org prompts only, keep the `org.manage` bypass, and set `teamDirectoryError: true` so the team group can show the load error instead of looking empty. `teamName` is resolved in that query, including for an admin who is not a member of the team.

List responses include `canEdit` so the UI can hide Delete and disable fields without a second round trip.

## Out of scope

- Variable substitution (`{{name}}` and similar).
- Version history, comments, folders, tags.
- Bundling Quick Compare context into the template.
- Inserting a prompt into a benchmark or a golden dataset row.
- Sharing outside the organization.
- Changing `quickPrompts` or `quickCompares` into the library. Those stay run records. They gain optional `promptTemplateId` and `promptTemplateEdited` only. An omitted id leaves the existing create path unchanged.

## Code map (when built)

| Piece | Path |
| --- | --- |
| Schema, repository, service | `apps/control-plane/src/lib/modules/prompts/` |
| Routes | `apps/control-plane/src/pages/api/orgs/[orgId]/prompt-templates/` |
| Library pages | `apps/control-plane/src/pages/app/prompts/`, `apps/control-plane/src/components/prompts/PromptsLibraryPage.svelte` |
| Picker | `apps/control-plane/src/components/prompts/PromptPicker.svelte` |
| Nav | Sidebar item in `apps/control-plane/src/layouts/AppLayout.astro`. Workspace column does not include Prompts. |
| Insert | `ModelQuickPrompt.svelte`, `QuickCompareWizard.svelte`, quick-prompt create handler and schema, quick-compare create handler and schema |

Svelte 5 runes only. Tailwind. Reuse `btn`, `btn--primary`, `form-input`, `form-label`, slate/brand colors already on the workspace column.

## Visual rules

This is app UI. Calm, dense, utility copy. It is not a marketing page.

- No card grid. A row is a link, not a card with an icon.
- No icon-in-a-circle, no gradient panel, no emoji, no illustration on the empty state.
- No entrance animation. Loading is a sentence, not a shimmer skeleton.
- The current column item uses the existing selected styles: `bg-brand-50 text-brand-700` (dark: `bg-brand-950/40 text-brand-300`).
- The primary button is the existing `btn btn--primary`. One primary per screen: `New prompt` on the list, `Save` on the editor, `Duplicate` on the read-only view, `Run prompt` or `Run match` on the run screens.
- Type matches the workspace, not a new scale. Page title `text-lg font-semibold` (same as the Quick Compare title). Names and the prompt textarea are `text-sm` (14px). Sharing, team name, time, character count, and the quiet empty lines are `text-xs text-slate-500` (12px). Dark mode uses the same `dark:` classes as the Quick Compare prompt box (`dark:border-gray-600 dark:bg-gray-900 dark:text-white` on fields, `dark:text-slate-400` on meta).
- After a successful save, focus moves to that row’s link in the list. After Duplicate, focus moves to the name field of the new copy.
- Empty copy is the two sentences already specified. Do not add a third paragraph. There is no DESIGN.md. Do not invent tokens. Use the classes above.

## Viewport

The workspace column already changes at `lg`. Prompts follows it.

**`lg` and up (1024px):** Column is `w-56`, sticky, full height under the app bar. Settings stays at the bottom. The list uses the remaining width. A row is one line: name truncates, then sharing (and team name), then relative time, aligned to the end of the row.

**Under `lg`:** The column is the existing horizontal scroller. Prompts is one more tab. Each tab is at least 44px tall. Groups stay in the same order, full width. A row is three lines: name, then `Team · Support · 2h ago`, then one truncated description line. Nothing is hover-only. `Show more`, `Use a saved prompt`, `Save prompt`, and `Duplicate` are visible buttons, at least 44px tall.

The picker is full screen under `lg` and a `max-w-lg` dialog at `lg` and up, as already specified. Search is a real label (`Search prompts` / `Use a saved prompt`), not a placeholder standing in as the label.

## Accessibility

- Column link uses `aria-current="page"` when the path is under `/prompts`, same as the other sections.
- Sharing is a word, not a color.
- Dialog traps focus. Escape closes. Focus returns to the opener.
- Errors use `role="alert"`.
- Hit targets for the column link, list rows, `New prompt`, `Use a saved prompt`, and picker rows are at least 44px.
- The textarea remains usable with the picker closed. A keyboard user can ignore saved prompts and type.

See [implementation-status.md](./implementation-status.md).

## Tests

Service tests only, in `apps/control-plane/src/test/modules/prompts/`, using vitest and the in-memory Mongo helper the way `apps/control-plane/src/test/modules/quick-prompt/quick-prompt.service.test.ts` does. No new browser suite.

| Case | Assert |
| --- | --- |
| Private prompt, creator | Listed and opened |
| Private prompt, other member | 404, absent from their list |
| Private prompt, `org.manage` | Listed and editable |
| Viewer who is also `team_member` on General | 403 on create, update, and delete. No `New prompt`, `Save`, or `Duplicate`. Insert still works |
| Same viewer, but the caller has `org.manage` | Create, update, and delete succeed |
| Team prompt, member of that team | Listed |
| Team prompt, org member not on that team | 404, absent from the list |
| Org prompt, any member | Listed |
| Membership lookup throws | Response includes the caller’s private prompts and org prompts, and no team prompts |
| Two creates with the same private name | Second returns the conflict sentence (duplicate key) |
| Two creates whose names differ only by case | Second returns the conflict sentence |
| Duplicate when `{name} copy` already exists | Insert of `copy` hits 11000, retry inserts `copy 2` |
| Duplicate | New row is private, owned by the caller, `presetId` is the current workspace |
| Submit with an id the caller cannot read | 404, run is not created |
| Submit with the id omitted | Run is created with no provenance fields |
| Submit with unchanged trimmed text | `promptTemplateEdited` is false. A later template edit does not flip the label |
| Submit after the user changes the textarea | `promptTemplateEdited` is true |
| Result viewed by someone who cannot read the prompt | Text is present, line is `From a prompt you can't access`, name is not in the payload |

## NOT in scope

- Variable substitution (`{{name}}` and similar). A prompt is literal text. Rationale: Try this model and Quick Compare send one string.
- Version history, comments, folders, and tags. Rationale: the list is a name plus the text.
- Bundling Quick Compare context into the template. Context stays typed per run.
- Inserting a prompt into a benchmark or a golden dataset row. Benchmarks run datasets.
- Sharing outside the organization. No public link, no email invite.
- Visual mockups for this spec. Skipped. The written layout, copy, and type sizes are the reference.
- A new design system. Type matches the existing workspace (`text-sm` / `text-xs`).

## What already exists

No `DESIGN.md`. Calibrate to the live workspace:

- Sidebar: `AppLayout.astro`. Prompts sits with Datasets and Model Collections. The workspace column is Quick Compare (gated), Benchmarks, and Settings.
- Sharing select labels: `SaveToCollectionModal.svelte` (`private` / `team` / `org`).
- Prompt textarea: `QuickCompareWizard.svelte` and `ModelQuickPrompt.svelte`. Both are plain strings today.
- Run records stay in `quickPrompts` and `quickCompares`. They gain optional `promptTemplateId` and `promptTemplateEdited`. An omitted id leaves today's create path unchanged.
- Buttons and fields: `btn`, `btn--primary`, `form-input`, `form-label`, slate text, brand selected state on the column.

## Failure modes

| Path | Production failure | Test | What the user sees |
| --- | --- | --- | --- |
| List when team membership lookup throws | Team prompts omitted. Private and org prompts still return. `org.manage` still bypasses. | Membership lookup throws | `teamDirectoryError: true`. The list is partial, not empty, and not a 500. |
| Two creates of the same name | Unique index rejects the second insert. | Two creates, including case-only difference | Conflict sentence. No second row. |
| Duplicate when `copy` is taken | Insert hits 11000 and retries the next suffix, through `copy 20`. | Duplicate when `copy` exists | The new private copy opens. After `copy 20`, the conflict sentence. |
| Submit with a present id the caller cannot read | Read check fails before the run is created. | Submit with an unreadable id | 404. No run row. |
| Submit with the id omitted | Existing create path. No provenance fields. | Submit with the id omitted | The run works as it does today. |
| Result after the template was deleted or shared away | Name lookup uses the viewer's read check. The stored flag is not recomputed. | Deleted prompt; unreadable prompt; later template edit | `From a deleted prompt`, `From a prompt you can't access`, or the stored edited/unedited line. |
| Viewer who is also `team_member` on General | Write keys from the team seat are refused. | Viewer plus General | 403. No `New prompt`, `Save`, or `Duplicate`. Insert still works. |

No path fails silently. Each one either keeps the current run behavior or returns a sentence the UI already specifies.

## Implementation Tasks

Synthesized from this review. Each task is a piece of the spec above. Checkbox as you ship.

- [x] **T1 (P1, human: ~3h / CC: ~20min)** — Organization library — Prompts beside Datasets and Model Collections
  - Surfaced by: Information architecture — a prompt is an org asset used by Quick Compare and the registry
  - Files: `apps/control-plane/src/layouts/AppLayout.astro`, `apps/control-plane/src/pages/app/prompts/`, `apps/control-plane/src/lib/find/routes.ts`
  - Verify: sidebar shows Prompts for `prompt.read`. Workspace column shows Quick Compare (when enabled), Benchmarks, and Settings. `/app/prompts` is the library. Old workspace prompt URLs redirect. Direct URL without `prompt.read` shows the access sentence.
- [ ] **T2 (P1, human: ~4h / CC: ~25min)** — Prompt templates API — Store, share, and duplicate
  - Surfaced by: Sharing and read-only — private / team / org, duplicate for non-owners
  - Files: `apps/control-plane/src/lib/modules/prompts/`, `apps/control-plane/src/pages/api/orgs/[orgId]/prompt-templates/`, `apps/control-plane/src/lib/modules/rbac/rbac.schema.ts`, `apps/control-plane/src/lib/db/migrations/025-prompt-templates.ts`, `apps/control-plane/src/lib/db/run-migrations.ts`, `apps/control-plane/src/test/modules/rbac/rbac.schema.test.ts`
  - Verify: hidden prompts return 404. Team prompts from every team the user belongs to are listed. Duplicate creates a private copy in the current workspace. A viewer who is also `team_member` on General gets 403 on create. `npx tsx apps/control-plane/src/lib/db/run-migrations.ts` creates the three partial unique indexes and the four permission keys on a database that already has migrations 001–024. The RBAC test expects 53 keys.
- [ ] **T3 (P1, human: ~4h / CC: ~25min)** — Prompts page — Two groups, quiet empty line, Show more
  - Surfaced by: Information architecture and states — first screen shows local then shared
  - Files: `apps/control-plane/src/components/prompts/`
  - Verify: empty local group keeps the heading and one line when shared rows exist. Show more loads the next 50 in that group only.
- [ ] **T4 (P1, human: ~3h / CC: ~20min)** — Editor and read-only view — Owners edit, everyone else duplicates
  - Surfaced by: Journey — opening a teammate's prompt
  - Files: `apps/control-plane/src/components/prompts/`
  - Verify: non-owner sees full text and Duplicate, no Save. Org admin gets the editor. Duplicate opens the new copy.
- [ ] **T5 (P1, human: ~4h / CC: ~25min)** — Picker — Insert and save from Try this model and Quick Compare
  - Surfaced by: Journey — reuse without retyping
  - Files: `apps/control-plane/src/components/prompts/PromptPicker.svelte`, `apps/control-plane/src/components/registry/ModelQuickPrompt.svelte`, `apps/control-plane/src/components/quick-compare/QuickCompareWizard.svelte`, `apps/control-plane/src/lib/modules/quick-prompt/`, `apps/control-plane/src/lib/features/quick-compare/workflows/quick-compare/`, `apps/control-plane/src/test/modules/quick-prompt/quick-prompt.service.test.ts`, `apps/control-plane/src/test/modules/quick-compare/`
  - Verify: replace confirm when the box has text. Run stores the snapshot plus optional `promptTemplateId` and `promptTemplateEdited`. An omitted id does not 404. An unreadable id 404s and does not create the run. Context is not filled from a prompt. Provenance is text, not a link.

_No new tasks from AI slop, beyond the visual rules already in this spec._
_No new tasks from a design system. Type classes are named above._

Sequential after the API exists. T1 (column and routes) can land beside T2 (schema, migration, service). T3, T4, and T5 wait on T2. T3 and T4 both edit `apps/control-plane/src/components/prompts/`, so they stay in one lane. T5 also edits quick-prompt and quick-compare, so it does not run beside unrelated work in those modules.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | — |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | — | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR (PLAN) | 10 issues, 0 critical gaps. Outside voice (Claude; Codex not installed): 5 gaps, all accepted |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | CLEAR (FULL) | score: 7/10 → 9/10, 7 decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

**VERDICT:** DESIGN + ENG CLEARED — ready to implement.
NO UNRESOLVED DECISIONS

