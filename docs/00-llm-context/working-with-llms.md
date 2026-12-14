# Working with an LLM on this repo

How to give a coding assistant the right context, and how to keep the docs true afterwards.

## Before you start

Read, in this order:

1. [system-summary.md](system-summary.md): product, processes, data model, hard rules.
2. [coding-standards.md](coding-standards.md): the patterns to copy.
3. [main-modules-summary.md](main-modules-summary.md): find the feature or module doc and its code folder.
4. That doc, and the workflow's [runbook](../runbooks/README.md) if you change how it runs or fails.
5. The UC slice of [user-stories-by-module.md](../00-product/user-stories-by-module.md), or the SYS slice of [system-use-cases.md](../00-product/system-use-cases.md).

Attach only what the task needs. Do not attach every module doc or the whole user-story file.

## Writing the prompt

Include:

- **Context:** `system-summary.md`, `coding-standards.md`, the feature or module doc, and the source files you are changing (the model must see the current code).
- **A nearby example:** an existing file to copy, such as `pages/api/orgs/[orgId]/teams/index.ts` for a route or `lib/modules/teams/` for a schema, repository and service.
- **Task:** current behavior, wanted behavior, the exact files to create or change, and the use case id.
- **For a route:** method, path, input, success and error responses, and the permission key.
- **Constraints, stated outright:** auth → tenant → permission checks; `organizationId` in every query; an audit row for every change; Svelte 5 runes; no provider calls in a web request; migrations that are safe to re-run.

For tests, name the behaviors and edge cases, and ask for a permission-denied case and a cross-org isolation case.

## After the change

- Run `pnpm test:run`, `pnpm astro check` and, for UI or flow changes, the relevant Playwright spec.
- Review the output against the feature doc. LLMs invent APIs, skip edge cases and drop tenant filters.
- Update docs in the same commit:

| Change | Update |
| --- | --- |
| A workflow's code path, data, settings or failure modes | Its runbook in `docs/runbooks/` |
| A feature's routes, collections, permissions or rules | Its doc in `docs/features/` or `docs/03-modules/` |
| A new feature or module | A new doc, plus a row in [main-modules-summary.md](main-modules-summary.md) |
| Stack, process roles or a hard rule | [system-summary.md](system-summary.md) |
| A new code pattern | [coding-standards.md](coding-standards.md) |
| Permissions or flags | Run `pnpm docs:inventory` (`scripts/permission-inventory.ts`) to regenerate the inventory; do not edit it by hand |

`apps/control-plane/src/test/docs/doc-paths.test.ts` fails when a living doc cites a file in backticks that no longer exists.

## Avoid

- Regenerating many modules at once. Change one at a time and diff.
- Generating code without `coding-standards.md`: style drifts.
- Letting a doc go stale after a change. The next generated change will copy the stale version.
