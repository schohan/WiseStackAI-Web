# Prompts — implementation status

**Status:** Shipped. Since 2026-12-02 each prompt belongs to one project (no organization library, no visibility). Spec: [module-context.md](./module-context.md). Product story: UC-1.14.

## Shipped

- `promptTemplates` collection, service, and `/api/orgs/:orgId/prompt-templates` (list, create, get, update, delete, duplicate, access).
- Migration `025-prompt-templates` adds `prompt.read`, `prompt.create`, `prompt.update`, and `prompt.delete`. Names are unique per project (`promptTemplates_project_name`).
- Prompts live on the project's Prompt stage (`/app/projects/:id/prompt`), with `/app/projects/:id/prompts/new` and `/app/projects/:id/prompts/:promptId`. No sidebar item.
- Editor for owners and org admins. Read-only view with Duplicate for everyone else.
- **Use a saved prompt** and **Save prompt** on Try this model.
- New match lists the project's prompts to select, with a link to create a prompt and return to the match.
- Runs store optional `promptTemplateId` and `promptTemplateEdited`. Result lines use that stored flag.

## Still nearby, unchanged

- Quick prompt execution and match execution stay in `quickPrompts` and `quickCompares`.
- Benchmarks do not insert prompt templates.

## Not in this module

Variable substitution, version history, folders, tags, and sharing outside the organization.
