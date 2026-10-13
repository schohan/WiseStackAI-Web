# Prompts — implementation status

**Status:** Shipped in the workspace. Spec: [module-context.md](./module-context.md). Product story: UC-1.14.

## Shipped

- `promptTemplates` collection, service, and `/api/orgs/:orgId/prompt-templates` (list, create, get, update, delete, duplicate, access).
- Migration `025-prompt-templates` adds `prompt.read`, `prompt.create`, `prompt.update`, and `prompt.delete`, plus the three partial unique name indexes.
- Workspace column item **Prompts** after Evaluations, routes `/prompts`, `/prompts/new`, and `/prompts/:promptId`.
- List with **In this workspace** and **Shared with you**, chips, search, and show more.
- Editor for owners and org admins. Read-only view with Duplicate for everyone else.
- **Use a saved prompt** and **Save prompt** on Try this model.
- New match lists workspace and shared prompts to select, with a link to create a prompt and return to the match.
- Runs store optional `promptTemplateId` and `promptTemplateEdited`. Result lines use that stored flag.

## Still nearby, unchanged

- Quick prompt execution and match execution stay in `quickPrompts` and `modelMatchers`.
- Evaluations do not insert prompt templates.

## Not in this module

Variable substitution, version history, folders, tags, and sharing outside the organization.
