# Prompts — implementation status

**Status:** Shipped as an organization library. Spec: [module-context.md](./module-context.md). Product story: UC-1.14.

## Shipped

- `promptTemplates` collection, service, and `/api/orgs/:orgId/prompt-templates` (list, create, get, update, delete, duplicate, access).
- Migration `025-prompt-templates` adds `prompt.read`, `prompt.create`, `prompt.update`, and `prompt.delete`, plus the three partial unique name indexes.
- Sidebar item **Prompts** beside Datasets and Model Collections. Routes `/app/prompts`, `/app/prompts/new`, and `/app/prompts/:promptId`. `/app/prompts?workspace=<id>` lists prompts saved from that workspace. Old workspace prompt URLs redirect there.
- The workspace hub lists prompts saved from or used in that workspace and links to the library. The workspace column does not contain Prompts.
- List with search, Mine / Team / Organization chips, and show more.
- Editor for owners and org admins. Read-only view with Duplicate for everyone else.
- **Use a saved prompt** and **Save prompt** on Try this model.
- New match lists workspace and shared prompts to select, with a link to create a prompt and return to the match.
- Runs store optional `promptTemplateId` and `promptTemplateEdited`. Result lines use that stored flag.

## Still nearby, unchanged

- Quick prompt execution and match execution stay in `quickPrompts` and `modelMatchers`.
- Evaluations do not insert prompt templates.

## Not in this module

Variable substitution, version history, folders, tags, and sharing outside the organization.
