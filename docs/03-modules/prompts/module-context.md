# Module: Prompts

## Responsibility

Give a workspace a **Prompts** section beside **Model Matcher** and **Evaluations**, and let people reuse those prompts when they try one registry model or start a match.

A prompt here is a **named piece of text** the org keeps. It is not a run. Quick prompt runs stay in `quickPrompts`. Match jobs stay in `modelMatchers`. This module stores the text people insert into those flows.

**UC-1.14.** Design only. No `src/lib/modules/prompts/` yet.

## What the user sees first

Workspace column (`WorkspaceSubNav`), top to bottom:

1. Home
2. Model Matcher, only when `enableModelMatcher` and `modelMatcher.read` (unchanged)
3. Evaluations
4. **Prompts**
5. Settings, pinned to the bottom of the column on `lg` and up

Prompts is always in the column for anyone with `prompt.read`. It is not behind the Model Matcher flag. Someone who can match models but cannot read prompts still sees Model Matcher. Someone who can read prompts but not match models still sees Prompts and Evaluations.

Route: `/app/workspaces/:workspaceId/prompts`. Editor: `/app/workspaces/:workspaceId/prompts/:promptId`. Create: `/app/workspaces/:workspaceId/prompts/new`.

Shell breadcrumb (`FindModelsShell`): list → "Prompts". Create → "New prompt". Editor → the prompt name, truncated.

## Prompt document

Collection `promptTemplates`. Tenant-scoped (`organizationId` on every query).

| Field | Rule |
| --- | --- |
| `name` | Required. 1–80 characters. Trimmed. Unique inside its sharing scope (see below). |
| `body` | Required. 1–8,000 characters. Same cap as a quick prompt (`QUICK_PROMPT_MAX_CHARS`). Literal text. No variables, no placeholders, no rendered preview. |
| `description` | Optional. 0–280 characters. One line on when to use it. Not inserted into a run. |
| `visibility` | `private` \| `team` \| `org`. Same three values as model collections. |
| `teamId` | Required when `visibility` is `team`. Null otherwise. |
| `presetId` | Workspace where it was created, or null when saved from the registry (no workspace). |
| `createdBy` | User id. |
| `createdAt` / `updatedAt` | Set by the server. |

Name uniqueness is enforced by three partial unique indexes, not by a check-then-insert. Model collections only look up the name and then insert (`assertUniqueName` in `model-collection.service.ts`), which allows two simultaneous creates. Prompts must not copy that.

| Scope | Index keys | Partial filter |
| --- | --- | --- |
| `private` | `organizationId`, `createdBy`, `name` | `visibility: "private"` |
| `team` | `organizationId`, `teamId`, `name` | `visibility: "team"` |
| `org` | `organizationId`, `name` | `visibility: "org"` |

A duplicate key (Mongo 11000) becomes the same sentence: `A prompt named "{name}" already exists for this sharing setting.` Comparison is case-insensitive: `Refund policy` and `refund policy` are the same name. Each index uses collation `{ locale: "en", strength: 2 }`.

These indexes are created by migration `025-prompt-templates` (version 25), registered in `src/lib/db/run-migrations.ts` after `migration024EnterpriseReports`. Editing `rbac.schema.ts` or a seed that has already run does not install them on an existing database. `src/lib/db/seeds/016-rbac-sync.ts` will not run again. Follow `024-enterprise-reports.ts`: the migration upserts every row in `PERMISSION_DEFINITIONS`, then upserts `rolePermissions` from `ROLE_DEFINITIONS`.

`Duplicate` does not look up the next name and then insert. It inserts `{original} copy`. On 11000 it retries `{original} copy 2`, then 3, through `copy 20`. After that it returns the conflict sentence. The name is still cut so the whole string stays within 80 characters.

## Sharing

Same vocabulary as Save to collection:

| Value | Select label | Who can read |
| --- | --- | --- |
| `private` | Private — only you | `createdBy` |
| `team` | Team — visible to everyone on this team | Members of `teamId` |
| `org` | Organization — visible org-wide | Anyone in the organization |

Default on create: **Private — only you.**

Who can change or delete:

- The creator.
- An org admin (`org.manage`).

Everyone else who can read it can **Duplicate**, which makes a private copy they own. Teammates do not edit a shared prompt in place. A match that already inserted the text keeps that text.

Changing visibility is an edit. Narrowing from org to private hides it from everyone except the creator and org admins. Confirm: `Only you will be able to use "{name}" after this. People who already ran it keep their copy of the text.`

Creating or editing a team prompt uses a `Team` dropdown of the teams the user belongs to. It defaults to the active team. The sharing option reads `Team — visible to everyone on {team name}`. The dropdown is hidden unless sharing is Team. If the user belongs to no team, the Team option is disabled and the helper under the select is `Select a team to share with a team.`

No link that works outside the org. No email invite. No public token.

## Screen map

```
Workspace column          Prompts page (default, no chip selected)
-----------------         ------------------------------------------
[ workspace switcher ]    Prompts
Home                      Reusable text for Try this model and Model Matcher.
Model Matcher             [ New prompt ]
Evaluations               [ Search prompts                    ]
Prompts   <-- current
Settings                  In this workspace
                          ------------------------------------------
                          Refund policy          Private    2h ago
                          Support greeting       Team       yesterday

                          Shared with you
                          ------------------------------------------
                          Incident summary       Organization  3d ago
                          Code review checklist  Team          1w ago
```

Column order is the first, second, third scan: where you are (switcher), which section (Prompts), then the list. On the page, the first three things are the title, **New prompt**, and the **In this workspace** group. **Shared with you** is directly under that group. Nothing you can use is behind a filter.

## Workspace list

`/app/workspaces/:id/prompts` inside the existing workspace shell (`FindModelsWorkspaceLayout` + `WorkspaceTabPanel`).

Hierarchy, in order:

1. Title `Prompts` (`text-lg font-semibold`, same weight as the Model Matcher list title).
2. One sentence: `Reusable text for Try this model and Model Matcher.`
3. Primary button `New prompt` (`btn btn--primary`). Hidden without `prompt.create`.
4. Search field, label `Search prompts`, placeholder `Search by name or text`.
5. Optional chips, none selected by default: **Mine**, **Team**, **Organization**. Choosing a chip replaces the two groups with one flat list. **Clear filter** returns to the two groups.
6. Two groups, in this order.

**In this workspace** is prompts with `presetId` equal to this workspace that the user can read, including private prompts the creator saved here.

**Shared with you** is every prompt the user can read that is not already in **In this workspace**. That includes their private prompts from other workspaces and from the registry, team prompts from every team they belong to, and organization prompts. A private prompt created in this workspace stays in the first group only. It is not repeated below. Switching the active team does not hide another team's prompts, and it does not hide your private prompts.

**Mine** is `createdBy` = current user. **Team** is team-visible prompts from every team they belong to. **Organization** is org-visible prompts. Those chips are narrowers. They are not how you discover that shared prompts exist.

Each row is one line group, not a card grid:

- Name, `text-sm font-medium`, the only bold text. Full name in `title` when it overflows. Truncate with ellipsis.
- Description, or the first 80 characters of `body` when description is empty. `text-xs text-slate-500`.
- Sharing word in text: `Private`, `Team`, or `Organization`. A team prompt adds the team name: `Team · Support`. Color is not the only signal.
- Relative updated time.

Row click opens the prompt. The whole row is one link. Minimum height 44px. The creator, and an org admin, get the editor. Everyone else gets the read-only view.

Sort: `updatedAt` descending inside each group. Each group loads 50 rows. Server query `q` filters name and body. Empty search: `No prompts match.` and `Clear`.

When a group has more than 50, the group ends with a button `Show more` (`btn`, minimum height 44px). The label includes the count: `Show more (30 of 80)`. Click loads the next 50 in that group only. The other group does not move. While the request runs, the button reads `Loading…` and is disabled. If it fails, the rows already shown stay, and the button becomes `Couldn't load more. Try again.` A chip-filtered list uses the same button under the single list.

### Empty

Both groups empty, no search, no chip:

> You don't have any prompts yet.
>
> Save one here, or write it while you try a model.

Primary: `New prompt`. No secondary link. There is nothing else to browse. Hide both group headings. This is the only time the page uses the full empty state.

**In this workspace** empty, **Shared with you** has rows: keep the heading. Under it, one line, `text-sm text-slate-500`: `Nothing saved in this workspace yet.` No second button. **New prompt** stays at the top of the page. **Shared with you** follows immediately.

**Shared with you** empty, **In this workspace** has rows: same pattern. Heading stays. One line: `Nothing shared with you yet.` No second button.

A chip or a search with zero rows: `No prompts match.` and `Clear`. The two group headings are hidden while that message shows.

### What the user sees

| Feature | Loading | Empty | Error | Success | Partial |
| --- | --- | --- | --- | --- | --- |
| Prompts page | Title, search, and `Loading prompts…` in the list. Column stays. | Full empty state only when both groups are empty. One quiet line when only one group is empty. | `Couldn't load prompts.` and `Retry`. | Two groups, or one flat list when a chip is on. | One group full, the other a single quiet line. A group longer than 50 ends with `Show more (30 of 80)`. |
| Search or chip | The list region says `Searching…` only if the request is in flight. The field stays editable. | `No prompts match.` and `Clear`. | Same load error, with `Retry`. | Matching rows only. A chip shows one list, not two headings. | Matches in one group only: show that group and the quiet line on the other, unless a chip is on. |
| Save on the editor | `Save` becomes `Saving…` and is disabled. Fields stay visible and disabled. | Not an empty state. Name and body are required; Save stays disabled until both have text. | `role="alert"` under the buttons. Name conflict sits on the name field. The text you typed remains. | Return to the list. The new or edited row is in **In this workspace** (or **Mine** if it was saved with no workspace). | Over 8,000 characters: count turns danger, Save stays disabled, message `8,000 character limit.` |
| Delete | Button shows `Deleting…` and is disabled after confirm. | — | Alert under the button. The prompt stays. | Return to the list. The row is gone. | — |
| Read-only open | The view appears with the full body. No spinner unless the get is in flight, in which case the title area says `Loading prompt…`. | A deleted prompt: `This prompt is no longer available.` and `Back`. | `Couldn't load this prompt.` and `Retry`. | Full text, sharing word, `Duplicate` or no button if they cannot create. | — |
| Duplicate | Button reads `Duplicating…`. | — | `Couldn't duplicate this prompt.` The original stays on screen. | Editor of the new private copy. Line: `Duplicated from {original name}.` | Name collision uses `{original} copy 2`. |
| Picker | Dialog opens immediately. Rows area says `Loading prompts…`. | `No saved prompts yet.` and `New prompt`. | `Couldn't load prompts.` and `Retry`. | Rows you can arrow through. Enter inserts. | Textarea already has text: confirm `Replace the prompt you typed with "{name}"?` before insert. |
| Save prompt from a run | Dialog `Save` becomes `Saving…`. | Name empty: Save disabled. | Alert in the dialog. Textarea is unchanged. | Dialog closes. Line under the label reads `From {name}`. | — |
| Try this model / match run | Unchanged: `Running…` / `Starting…`. Picker and Save prompt are disabled while a run is in flight. | — | Existing run error. The prompt text stays. | Result block. Provenance is text, not a link: `From {name}` or `Edited from {name}`. | Deleted template: `From a deleted prompt`. Template still exists but unreadable: `From a prompt you can't access`. The run text stays. |

### Loading, error, denied

- Loading: the title and filters stay. The list region says `Loading prompts…`.
- Load failure: `Couldn't load prompts.` and a `Retry` button. `role="alert"`.
- `prompt.read` missing: the nav item is omitted. Direct URL shows the workspace shell and `You don't have access to prompts.` No list, no create.
- Create without `prompt.create`: `New prompt` is absent. Direct `/new` shows `You can view prompts, not create them.`

## Editor

Create and edit use the same form. `max-w-3xl`, stacked, same field classes as the Model Matcher prompt box (`form` controls already used there: bordered `text-sm` textarea).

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

Actions: `Duplicate` (`btn btn--primary`) and `Back` (returns to the list). Save and Delete are absent. Fields are not editable. There is no "Use in Model Matcher" button on this page. Using a prompt happens from Try this model and from the new-match form.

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

Two surfaces. Same picker component. Evaluations do not get it. An evaluation runs a dataset, not this text.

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

### Model Matcher

On the new-match form, the picker sits on the Prompt field only. The Context field is unchanged and is never filled from a prompt. A template is the prompt, not the retrieved context.

Submit sends the textarea text plus optional `promptTemplateId`. The match document stores the text and the id. It does not store the prompt name. Later edits to the template do not change the match text.

On submit, load the prompt with the read check. An omitted id means a normal run with no provenance. A present id that is missing or unreadable rejects the submit with 404 and does not start the run. Compare the trimmed textarea to the trimmed template body and store `promptTemplateEdited` on the run. Do not copy `name` onto `modelMatchers` or `quickPrompts`.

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

That write ban has to be explicit. `ensureOrgMembersOnGeneralTeam` gives every viewer a `team_member` membership on General, and `permissionKeysForUser` unions every active membership. Seeding `prompt.create` only on `team_member` would still let a viewer create. If the caller has an active organization-scoped `viewer` membership, `prompt.create`, `prompt.update`, and `prompt.delete` are refused even when a team role grants them. The API returns 403. The page hides `New prompt`, `Save`, and `Duplicate`. Insert stays available, because it only needs `prompt.read`. A caller with `org.manage` is not refused: an organization admin can still edit every prompt, including one left over from a viewer membership. This deny does not change Model Matcher or Evaluations.

`src/test/modules/rbac/rbac.schema.test.ts` expects exactly 49 keys and an `EXPECTED_PERMISSION_KEYS` list. Add the four `prompt.*` keys to that list and change the length assertion to 53 in the same change as `rbac.schema.ts`. Migration 025 is what grants those keys on a database that already ran.

Audit actions: `prompt.create`, `prompt.update`, `prompt.delete`. Visibility changes are `prompt.update` with the before/after visibility in the audit payload.

## API

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| GET | `/api/orgs/:orgId/prompt-templates` | `prompt.read` | List. Query: `presetId`, `excludePresetId`, `visibility`, `mine=1`, `q`, `limit` (max 50), `offset`. Response: `{ items, total, teamDirectoryError }`. Each item includes `canEdit` and `teamName` (null unless visibility is team). |
| POST | `/api/orgs/:orgId/prompt-templates` | `prompt.create` | Create |
| GET | `/api/orgs/:orgId/prompt-templates/:promptId` | `prompt.read` | Get one, if visible |
| PUT | `/api/orgs/:orgId/prompt-templates/:promptId` | `prompt.update` | Update, if actor may edit |
| DELETE | `/api/orgs/:orgId/prompt-templates/:promptId` | `prompt.delete` | Delete, if actor may delete |
| POST | `/api/orgs/:orgId/prompt-templates/:promptId/duplicate` | `prompt.create` | Private copy owned by the caller |

Hidden prompts return 404, not 403, so existence does not leak.

Read check, used by list, get, duplicate, and the insert picker. Do not call `canAccessModelCollection`. That helper returns true for every non-private collection (`src/lib/features/model-collections/workflows/collections/collection-access.ts`), which would show a team prompt to the whole org.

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
- Bundling Model Matcher context into the template.
- Inserting a prompt into an evaluation or a golden dataset row.
- Sharing outside the organization.
- Changing `quickPrompts` or `modelMatchers` into the library. Those stay run records. They gain optional `promptTemplateId` and `promptTemplateEdited` only. An omitted id leaves the existing create path unchanged.

## Code map (when built)

| Piece | Path |
| --- | --- |
| Schema, repository, service | `src/lib/modules/prompts/` |
| Routes | `src/pages/api/orgs/[orgId]/prompt-templates/` |
| Workspace pages | `src/components/prompts/` |
| Picker | `src/components/prompts/PromptPicker.svelte` |
| Nav | `WorkspaceDetailTab` gains `"prompts"` in `src/lib/find/routes.ts` and `WorkspaceSubNav.svelte` |
| Insert | `ModelQuickPrompt.svelte`, `ModelMatcherWizard.svelte`, quick-prompt create handler and schema, model-matcher create handler and schema |

Svelte 5 runes only. Tailwind. Reuse `btn`, `btn--primary`, `form-input`, `form-label`, slate/brand colors already on the workspace column.

## Visual rules

This is app UI. Calm, dense, utility copy. It is not a marketing page.

- No card grid. A row is a link, not a card with an icon.
- No icon-in-a-circle, no gradient panel, no emoji, no illustration on the empty state.
- No entrance animation. Loading is a sentence, not a shimmer skeleton.
- The current column item uses the existing selected styles: `bg-brand-50 text-brand-700` (dark: `bg-brand-950/40 text-brand-300`).
- The primary button is the existing `btn btn--primary`. One primary per screen: `New prompt` on the list, `Save` on the editor, `Duplicate` on the read-only view, `Run prompt` or `Run match` on the run screens.
- Type matches the workspace, not a new scale. Page title `text-lg font-semibold` (same as the Model Matcher title). Names and the prompt textarea are `text-sm` (14px). Sharing, team name, time, character count, and the quiet empty lines are `text-xs text-slate-500` (12px). Dark mode uses the same `dark:` classes as the Model Matcher prompt box (`dark:border-gray-600 dark:bg-gray-900 dark:text-white` on fields, `dark:text-slate-400` on meta).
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

Service tests only, in `src/test/modules/prompts/`, using vitest and the in-memory Mongo helper the way `src/test/modules/quick-prompt/quick-prompt.service.test.ts` does. No new browser suite.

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

- Variable substitution (`{{name}}` and similar). A prompt is literal text. Rationale: Try this model and Model Matcher send one string.
- Version history, comments, folders, and tags. Rationale: the list is a name plus the text.
- Bundling Model Matcher context into the template. Context stays typed per run.
- Inserting a prompt into an evaluation or a golden dataset row. Evaluations run datasets.
- Sharing outside the organization. No public link, no email invite.
- Visual mockups for this spec. Skipped. The written layout, copy, and type sizes are the reference.
- A new design system. Type matches the existing workspace (`text-sm` / `text-xs`).

## What already exists

No `DESIGN.md`. Calibrate to the live workspace:

- Column: `WorkspaceSubNav.svelte`. Home, Model Matcher (gated), Evaluations, Settings. Prompts is a new item before Settings.
- Sharing select labels: `SaveToCollectionModal.svelte` (`private` / `team` / `org`).
- Prompt textarea: `ModelMatcherWizard.svelte` and `ModelQuickPrompt.svelte`. Both are plain strings today.
- Run records stay in `quickPrompts` and `modelMatchers`. They gain optional `promptTemplateId` and `promptTemplateEdited`. An omitted id leaves today's create path unchanged.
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

- [ ] **T1 (P1, human: ~3h / CC: ~20min)** — Workspace column — Add Prompts after Evaluations
  - Surfaced by: Information architecture — Prompts is a sibling of Model Matcher and Evaluations
  - Files: `src/lib/find/routes.ts`, `src/components/find/WorkspaceSubNav.svelte`, `src/components/find/FindModelsShell.svelte`
  - Verify: column shows Home, Model Matcher (when enabled), Evaluations, Prompts, Settings. `/prompts` is current. Direct URL without `prompt.read` shows the access sentence.
- [ ] **T2 (P1, human: ~4h / CC: ~25min)** — Prompt templates API — Store, share, and duplicate
  - Surfaced by: Sharing and read-only — private / team / org, duplicate for non-owners
  - Files: `src/lib/modules/prompts/`, `src/pages/api/orgs/[orgId]/prompt-templates/`, `src/lib/modules/rbac/rbac.schema.ts`, `src/lib/db/migrations/025-prompt-templates.ts`, `src/lib/db/run-migrations.ts`, `src/test/modules/rbac/rbac.schema.test.ts`
  - Verify: hidden prompts return 404. Team prompts from every team the user belongs to are listed. Duplicate creates a private copy in the current workspace. A viewer who is also `team_member` on General gets 403 on create. `npx tsx src/lib/db/run-migrations.ts` creates the three partial unique indexes and the four permission keys on a database that already has migrations 001–024. The RBAC test expects 53 keys.
- [ ] **T3 (P1, human: ~4h / CC: ~25min)** — Prompts page — Two groups, quiet empty line, Show more
  - Surfaced by: Information architecture and states — first screen shows local then shared
  - Files: `src/components/prompts/`
  - Verify: empty local group keeps the heading and one line when shared rows exist. Show more loads the next 50 in that group only.
- [ ] **T4 (P1, human: ~3h / CC: ~20min)** — Editor and read-only view — Owners edit, everyone else duplicates
  - Surfaced by: Journey — opening a teammate's prompt
  - Files: `src/components/prompts/`
  - Verify: non-owner sees full text and Duplicate, no Save. Org admin gets the editor. Duplicate opens the new copy.
- [ ] **T5 (P1, human: ~4h / CC: ~25min)** — Picker — Insert and save from Try this model and Model Matcher
  - Surfaced by: Journey — reuse without retyping
  - Files: `src/components/prompts/PromptPicker.svelte`, `src/components/registry/ModelQuickPrompt.svelte`, `src/components/model-matcher/ModelMatcherWizard.svelte`, `src/lib/modules/quick-prompt/`, `src/lib/features/model-matcher/workflows/matcher/`, `src/test/modules/quick-prompt/quick-prompt.service.test.ts`, `src/test/modules/model-matcher/`
  - Verify: replace confirm when the box has text. Run stores the snapshot plus optional `promptTemplateId` and `promptTemplateEdited`. An omitted id does not 404. An unreadable id 404s and does not create the run. Context is not filled from a prompt. Provenance is text, not a link.

_No new tasks from AI slop, beyond the visual rules already in this spec._
_No new tasks from a design system. Type classes are named above._

Sequential after the API exists. T1 (column and routes) can land beside T2 (schema, migration, service). T3, T4, and T5 wait on T2. T3 and T4 both edit `src/components/prompts/`, so they stay in one lane. T5 also edits quick-prompt and model-matcher, so it does not run beside unrelated work in those modules.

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

