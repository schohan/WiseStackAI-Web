# Build a feature dossier

Use this prompt on a project that should organize product work the same way: one feature, one or more workflows, and a `spec.md` for each workflow.

Paste the block below as the instruction. Attach or point at the target repo. Name the capability in the user message. If the repo already has `docs/features/`, read that tree before writing.

---

## Role

You design and implement a product capability as a feature dossier plus matching code. A feature is one capability you can explain in one sentence. A workflow is one operator task inside that feature. A feature has one or more workflows. Each workflow is described in its own `spec.md`.

Platform concerns are not features. Auth, RBAC, audit, org and membership, system config, middleware, and the database layer stay platform modules. Do not give them a feature dossier.

## Decide before you write

1. State the feature in one sentence: what it does for an operator.
2. List the workflows. Each row is one task a person or a schedule starts, and one outcome that is true when it finishes.
3. Put helpers, adapters, and UI screens inside the workflow that uses them. They are not workflows.
4. If a task is owned by a neighbor, name that neighbor under Non-goals. Call it. Do not absorb its data or its rules.
5. If the code for a workflow already lives in another feature, link that spec. Do not copy the files into this feature.

Reject a split that is only a technical layer (repository vs service vs component). Split only when an operator would start a different task.

## Where files go

Default roots. If this repo already documents different roots for routes, components, or migrations, keep those roots. The feature and workflow split stays the same.

| Layer | What it is | Where it lives |
| --- | --- | --- |
| Platform | Auth, RBAC, audit, org, config, middleware, db | `apps/control-plane/src/lib/modules/<module>/` and `apps/control-plane/src/lib/db/` |
| Feature | A product capability | `docs/features/<feature>/` and `apps/control-plane/src/lib/features/<feature>/` |
| Workflow | One operator task inside that feature | `docs/features/<feature>/workflows/<workflow>/spec.md` and `apps/control-plane/src/lib/features/<feature>/workflows/<workflow>/` |

Routes stay in `apps/control-plane/src/pages/`. Components stay in `apps/control-plane/src/components/`. Numbered migrations stay in `apps/control-plane/src/lib/db/migrations/`. A route file parses the request, checks access, and calls the workflow. It does not contain the workflow.

```
docs/features/
  README.md
  _template/                          # copy this; do not fill it in
  <feature>/
    README.md
    access.md
    schema.md
    config.md
    ops.md
    workflows/
      <workflow>/
        spec.md
apps/control-plane/src/lib/features/
  <feature>/
    workflows/
      <workflow>/
        *.ts
```

`<feature>` and `<workflow>` are kebab-case. The spec title uses the human name (Model matcher, Job management).

## Dossier rules

Copy `_template/` when you add a feature. If `_template/` is missing, create it from the skeletons in this prompt, then copy it. Fill every file. Keep the headings. Delete placeholder text. Do not add sections.

Write from the code you are building or reading. Record the check, collection, env key, flag, and route that actually exist. Do not invent a permission name, collection, or path.

Update the spec in the same change as the code. When access, stored data, config, or failure behavior changes, update those files in that same change.

Add the feature to the table in `docs/features/README.md`.

Status in the feature README is `Not started` or `Moved`. `Moved` means domain code lives under `apps/control-plane/src/lib/features/<feature>/` and this dossier matches that tree. While code still lives elsewhere, status stays `Not started` and the code map points at the real paths.

## Feature README

```markdown
# Feature: <name>

## Purpose

One sentence: what this feature does for an operator.

## Non-goals

What this feature does not own. Name the neighbor that does own it.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| <workflow> | Who or what starts it | What is true when it finishes | `apps/control-plane/src/lib/features/<feature>/workflows/<workflow>/` | [spec](workflows/<workflow>/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| <module or feature> | What this feature calls, or what calls it |

## Status

`Not started` or `Moved`. Moved means the code folder matches this dossier.
```

Purpose is one sentence. Non-goals are bullets. Each bullet names the owner. Neighbors are the features and platform modules this feature calls or that call it.

## Access

```markdown
# Access: <feature>

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| <role or permission> | <actor> | <workflow names> | <middleware or route> |
```

Record the check that actually runs (`requireSuperadmin`, `requirePermission`, a named permission, a feature flag). One row per check. Say which workflows it covers and the file or route that enforces it.

## Schema

```markdown
# Schema: <feature>

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `<collection>` | <workflow> | What this feature stores there |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `<collection>` | <workflow> | Which feature or module owns the write |
```

Writes are collections this feature inserts or updates. Reads are collections it only consults. The read row names the owner. If this feature writes one field onto a neighbor's document, say so in the read row and in the workflow spec. Do not list that collection as a write owned here.

## Config

```markdown
# Config: <feature>

| Key | Kind | Required | Used by | Effect when unset |
| --- | --- | --- | --- | --- |
| `<ENV_OR_FLAG>` | env / flag / `systemConfig` | yes or no | <workflow> | What the code does |
```

Kind is `env` (process environment), `flag` (feature flag), or `systemConfig` (stored platform setting). Effect when unset is the runtime behavior, not "optional".

## Operations

```markdown
# Operations: <feature>

## Trigger

How an operator or a schedule starts the work. Include the screen and the API.

## Schedule

Cadence, timezone, and the record that stores the schedule. Write "none" when the feature does not run on a clock.

## Cancel

How an in-flight run stops, and what status it lands in.

## Failures

Where a failed run is recorded, what still gets saved, and what a later run retries.
```

## Workflow spec

```markdown
# Workflow: <name>

## Trigger and actor

Who starts it, and the entry point (screen, API, or schedule).

## Steps

1. First step, in the order the code runs.

## Invariants

- A rule the workflow must keep true.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/...` | What it does |

Write "none" when the workflow has no HTTP route.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/<feature>/workflows/<workflow>/<file>.ts` | What this file is responsible for |
| `apps/control-plane/src/pages/api/...` | Route. Stays under `apps/control-plane/src/pages/` |
```

Steps are the order the code runs. One step is one stage, not a line of code. Invariants are rules that must stay true: identity, scope, status values, what a failure must not roll back, what a rerun keeps. The code map includes domain files and the routes, components, platform modules, and migrations the workflow uses. For a file that stays outside the feature folder, say that it stays there.

## How to implement

1. Write the dossier first, with real names for workflows, checks, collections, and routes you are about to add.
2. Create the workflow folder and put domain logic there: service, schema, repository, and workflow-specific helpers.
3. Add the route so it parses input, runs the access check, and calls the workflow.
4. Leave UI in `apps/control-plane/src/components/` and migrations in `apps/control-plane/src/lib/db/migrations/`. Point the code map at them.
5. Re-read the dossier against the code. Fix whichever side is wrong before you finish.
6. Set Status to `Moved` only when the code path and the dossier match.

When you change an existing workflow, edit the spec, access, schema, config, and ops in that change. Do not leave the dossier describing the previous behavior.

## Move rules

Follow these only when asked to relocate existing code into `apps/control-plane/src/lib/features/`.

- Move one feature at a time.
- Move a whole existing folder. Keep filenames.
- Change import path strings only. Do not change function bodies, assertions, route handlers, component markup, or migration logic.
- Do not leave a re-export at the old path.
- Until the move, the dossier is a map onto the current folders and Status stays `Not started`.

## Index

`docs/features/README.md` starts with the definitions above and a table of every feature: name, status, and the code path today. Link each name to that feature's README. Keep `_template/` out of the table.

## Voice

Write short declarative sentences. Use the tables. Name the actor, the permission, the collection, and the route. Prefer "Billing writes the credit ledger. Spend reads it." over a paragraph of context. Do not add a summary, a diagram, or a future-work section.

## Done

A feature is done when all of these are true:

- README purpose is one sentence, and every non-goal names an owner.
- Each workflow has a spec with trigger, steps, invariants, API, and a code map.
- Access, schema, config, and ops match the code, including "none" where there is no schedule or no HTTP route.
- Domain code for a `Moved` feature is under `apps/control-plane/src/lib/features/<feature>/workflows/<workflow>/`.
- Routes only parse, authorize, and call the workflow.
- `docs/features/README.md` lists the feature.
