# Module: Project

## Responsibility

Manages projects. A project is the unit of work for one use case and owns its datasets, prompts, Quick Compares, benchmarks, approved models, and decision history. A project has no scenario; each benchmark and Quick Compare picks one.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/projects` | List projects the caller can see |
| POST | `/api/orgs/:orgId/projects` | Create a new project |
| GET | `/api/orgs/:orgId/projects/:projectId` | Get project details |
| PUT | `/api/orgs/:orgId/projects/:projectId` | Update name, description, requirements, visibility, team, or status (archive/unarchive) |
| DELETE | `/api/orgs/:orgId/projects/:projectId` | Delete a project (blocked while benchmarks run, queue, or monitor) |
| POST | `/api/orgs/:orgId/projects/:projectId/clone` | Clone a project |
| GET / PUT | `/api/orgs/:orgId/projects/:projectId/owner` | Read or transfer the owner |
| PUT / DELETE | `/api/orgs/:orgId/projects/:projectId/prompt-pin` | Set or clear the default prompt |
| PUT | `/api/orgs/:orgId/projects/:projectId/drift-watch` | Drift watch settings |
| GET | `/api/orgs/:orgId/projects/:projectId/match` | Match the project against the registry |
| GET / POST | `/api/orgs/:orgId/projects/:projectId/recommendations` | Read or select recommendations |
| POST | `/api/orgs/:orgId/projects/:projectId/accept-benchmark` | Approve a benchmark's model |
| POST | `/api/orgs/:orgId/projects/:projectId/decision-without-benchmark` | Approve a model from a Quick Compare |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `projects` | Read/Write | Project records scoped to org (team optional) |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Organization module | Validates orgId exists and is active |
| Team module | Validates teamId when the project is team-visible |
| Billing module | Checks tier limits on projects per org (`maxProjects`) |
| Audit module | Logs project lifecycle events |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `project.create` | Create a project |
| `project.read` | View project details and contents |
| `project.update` | Update project settings |
| `project.delete` | Delete a project |

## Invariants

- Project name must be unique within its team, or within the org when `teamId` is null.
- **Ownership.** Every project has an owner (`ownerId`, falling back to `createdBy` for old projects; use `projectOwnerId()`). The owner, not the creator, can see a private project and can rename, archive or delete it (organization admins and superadmins can too). Transfer happens in **Settings → Owner** (`ProjectOwnerSection`; the overview's "Manage owner" link goes to `#owner`). The owner, an org admin, or an admin of the project's team can transfer to any active member who can see the project; `GET …/owner` returns `canTransfer` and the candidates, and the section explains when there is no one to transfer to. Each transfer writes `project.owner_transfer` to the audit log and notifies the new owner. When an owner leaves the org, their projects move to whoever removed them.
- Projects are scoped to `organizationId`. `teamId` is null for org-level projects. Visibility is `private`, `team`, or `org`.
- Projects support `status`: `active`, `archived` (set through PUT).
- Datasets, synthesis jobs, and prompts require a `projectId` and follow that project's access. Benchmarks and runs reject a dataset or prompt from another project.
- Project count per org is enforced by `maxProjects` from the plan's `TIER_LIMITS`.

## Document Structure

```
{
  _id, organizationId, teamId,   // teamId null for org-level
  name, description,
  requirements,                  // compliance and limits
  visibility: "private" | "team" | "org",
  status: "active" | "archived",
  createdBy, ownerId,
  pinnedPrompt,                  // default prompt { templateId, version, ... }
  createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/projects/project.schema.ts` | Interfaces for Project document and input types |
| `apps/control-plane/src/lib/modules/projects/project.repository.ts` | Data access for projects collection (scoped to orgId) |
| `apps/control-plane/src/lib/modules/projects/project.service.ts` | Name uniqueness, tier limits, delete rules, clone, match |
| `apps/control-plane/src/lib/modules/projects/project-access.ts` | Visibility and access checks |
| `apps/control-plane/src/pages/api/orgs/[orgId]/projects/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/projects/[projectId].ts` | GET detail, PUT update, DELETE |

## System Use Cases

- **SYS-8:** Create Project
- **UC-1.6:** Upload and Manage Golden Datasets (datasets belong to projects)
- **UC-1.7:** Run Custom Benchmark (benchmarks belong to projects)
