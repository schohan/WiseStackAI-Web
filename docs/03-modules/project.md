# Module: Project

## Purpose

A project is the unit of work for one use case. It owns its datasets, prompts, Quick Compares,
benchmarks, approved model and decision history. A project has no scenario; each benchmark and
Quick Compare picks one.

## What it does

- Create, list, read, update, archive/unarchive (`status`), clone and delete projects.
- Owner transfer, the pinned (default) prompt, drift watch settings, registry match,
  recommendations and model approval, through sub-routes.
- Enforces the org's project limit on create and clone.

## Access

- Visibility is `private`, `team` or `org`. A private project is visible only to its owner.
  Projects owned by a superadmin are hidden from everyone else. Hidden and missing both return 404
  (`findAccessibleProject` in `lib/modules/projects/project-access.ts`).
- In a team context the list shows that team's non-private projects plus the caller's private ones;
  in org context it shows org-wide projects plus the caller's own.
- Permissions: `project.read`, `project.create` (create, clone), `project.update`, `project.delete`.
- Renaming, editing description or compliance requirements, archiving and deleting also need the
  caller to be the owner, an org admin or a superadmin.
- Datasets, synthesis jobs and prompts require a `projectId` and follow that project's access.
  Benchmarks and runs refuse a dataset or prompt from another project.
- Suspended orgs are blocked before any project route runs (see [organization](organization.md)).

### Ownership

`ownerId` (falling back to `createdBy` on old projects; use `projectOwnerId()`) is who answers for
the project: decisions, drift alerts and approvals route to them. The owner, an org admin or an admin
of the project's team can transfer ownership to any active member who can see the project
(`GET .../owner` returns `canTransfer` and the candidates). Each transfer writes
`project.owner_transfer` and notifies the new owner. When an owner leaves the org, their projects move
to whoever removed them (`reassignProjectsOfDepartedMember`).

### Limits

`checkProjectLimit` reads `maxProjects` from `effectiveOrgLimits`
(`lib/features/billing/workflows/accounts/org-limits.ts`): the plan default plus any per-org override
on the billing account. Delete is refused while a benchmark on the project is running or queued, or has
drift watch on (`ProjectDeleteBlockedError`).

## Data

`projects` (`lib/modules/projects/project.schema.ts`):

```
{ _id, organizationId, teamId | null, name, description?,
  requirements: { taskType, minPerformance?, compliance?, providers?, deployment?, minContextWindow? },
  visibility: "private" | "team" | "org", status?: "active" | "archived",
  createdBy, ownerId?, pinnedPrompt?: { templateId, version, pinnedAt, pinnedBy },
  createdAt, updatedAt }
```

Names are unique within the team, or within the org when `teamId` is null (checked in code, not by
an index). Audit actions: `project.create`, `project.update`, `project.delete`, `project.owner_transfer`.

## Routes

Folder: `pages/api/orgs/[orgId]/projects/`.

| Method | Route | Permission |
| --- | --- | --- |
| GET, POST | `/projects` | `project.read`, `project.create` |
| GET, PUT, DELETE | `/projects/[projectId]` | `project.read`, `project.update`, owner/admin for delete |
| POST | `/projects/[projectId]/clone` | `project.create` |
| GET, PUT | `/projects/[projectId]/owner` | `project.read`, `project.update` |
| PUT, DELETE | `/projects/[projectId]/prompt-pin` | `project.update` and `prompt.read` |
| PUT | `/projects/[projectId]/drift-watch` | `project.update` and `drift.configure` |
| GET | `/projects/[projectId]/match` | `project.read` |
| GET, POST | `/projects/[projectId]/recommendations` | `project.read`; POST `benchmark.run` |
| POST | `/projects/[projectId]/accept-benchmark` | `project.update` |
| POST | `/projects/[projectId]/decision-without-benchmark` | `benchmark.run` |
| POST | `/projects/[projectId]/examples/run` | `benchmark.run` (`quickCompare.run` for a model-match example) |

## Code map

| File | Role |
| --- | --- |
| `lib/modules/projects/project.schema.ts` | Document, inputs, drift watch types, errors |
| `lib/modules/projects/project.repository.ts` | Org-scoped data access, visibility filters |
| `lib/modules/projects/project.service.ts` | Create/update/delete/clone, limits, delete rules, registry match |
| `lib/modules/projects/project-access.ts` | Visibility checks for routes and child resources |
| `lib/modules/projects/project-owner.ts` | Ownership, transfer, reassignment on departure |
| `lib/modules/projects/project-model-filter.ts` | Refuses models outside the project's compliance requirements |

## Not built

- Archived projects are not read-only; PUT still edits them.
- No `?status=` filter on the list; it returns active and archived projects.
