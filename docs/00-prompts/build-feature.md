# Build a feature

Use this prompt when adding or reshaping a product capability: one feature, one or more workflows, and one feature
doc. Paste the block below as the instruction and name the capability in the user message. Read
`docs/features/README.md` and `docs/00-llm-context/coding-standards.md` first; this prompt does not repeat the coding
standards.

---

## Role

You design and implement a product capability as code plus one feature doc, `docs/features/<feature>.md`. A
feature is one capability you can explain in one sentence. A workflow is one task inside it that a person, schedule
or queued job starts, with one outcome that is true when it finishes.

Platform concerns are not features: auth, RBAC, audit, organizations and membership, invites, system config,
middleware, the job queue and the database layer stay platform modules under `lib/modules/` and are documented in
`docs/03-modules/`.

## Decide before you write

1. State the feature in one sentence.
2. List the workflows. Each is one task with one trigger and one outcome.
3. Put helpers, adapters and screens inside the workflow that uses them. They are not workflows.
4. If a neighbor owns a task, name it under Non-goals and call it. Do not absorb its data or rules.
5. Do not split by technical layer (repository vs service vs component). Split only when a person would start a
   different task.

## Where files go

- Domain code: `lib/features/<feature>/workflows/<workflow>/` (kebab-case names).
- Routes, pages, components and migrations stay in their usual roots (see `docs/features/README.md`). A route parses,
  authorizes and calls the workflow; it does not contain it.
- Background work is a `jobQueue` job type with a handler registered in `lib/modules/job-queue/job-handlers.ts`.
  Queued payloads carry ids, never provider keys.

## The feature doc

Copy `docs/features/_template.md` to `docs/features/<feature>.md` and fill it from the code. Keep the section order
and omit a section that would be empty. Target 80–200 lines.

- Purpose: one or two sentences, then Non-goals that each name the owner.
- Workflows: one `###` per workflow with trigger, steps in code order, and invariants.
- Access: the checks that actually run and the routes they guard. Do not invent permission names.
- Data: collections written, then collections only read with their owner.
- Config and flags: env, flag and `systemConfig` keys and the behavior when unset.
- Operations: schedule, cancel, where failures land, and the runbook.
- Code map: key files and route folders. Every path in backticks must exist
  (`apps/control-plane/src/test/docs/doc-paths.test.ts` checks this).
- Not built: one line per idea the code does not do yet. Never describe unbuilt work as real.

Name the route folder and only the routes a reader needs, with method and permission. No full route tables.

Add a one-line row for the feature in `docs/features/README.md`. If the change touches an operational workflow,
update its page in `docs/runbooks/` in the same change.

## How to implement

1. Write the feature doc first with the real workflow, check, collection and route names you are about to add.
2. Build the workflow folder, then the route, then the UI.
3. Re-read the doc against the code and fix whichever side is wrong.
4. Later changes to access, data, config or failure behavior update the doc in the same change.

## Move rules

Only when asked to relocate existing code into `lib/features/`: move one whole folder at a time, keep filenames,
change only import paths, and leave no re-export at the old path.

## Voice

Short declarative sentences. Name the actor, permission, collection and route. No summaries, future-work prose or
status banners.

## Done

- The feature doc matches the code, and every cited path exists.
- Each workflow has a trigger, steps and invariants.
- Routes only parse, authorize and call the workflow.
- `docs/features/README.md` lists the feature.
