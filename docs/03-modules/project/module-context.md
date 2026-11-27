# Module: Project

## Responsibility

Manages project workspaces within teams for organizing presets, golden datasets, evaluations, and decision history.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/teams/:teamId/projects` | List projects in a team |
| POST | `/api/orgs/:orgId/teams/:teamId/projects` | Create a new project |
| GET | `/api/orgs/:orgId/teams/:teamId/projects/:projectId` | Get project details |
| PUT | `/api/orgs/:orgId/teams/:teamId/projects/:projectId` | Update project name/description |
| DELETE | `/api/orgs/:orgId/teams/:teamId/projects/:projectId` | Archive a project (soft delete) |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `projects` | Read/Write | Project records scoped to org + team |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Organization module | Validates orgId exists and is active |
| Team module | Validates teamId exists within the org |
| Billing module | Checks tier limits on projects per team |
| Audit module | Logs project lifecycle events |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `project.create` | Create a project |
| `project.read` | View project details and contents |
| `project.update` | Update project settings |
| `project.delete` | Archive a project |

## Invariants

- Project name must be unique within a team.
- Projects are scoped to `organizationId` + `teamId`. Every query must include both.
- Projects support `status`: `active`, `archived`. Archived projects are read-only.
- Deleting a project archives it (soft delete) — associated presets, datasets, and evaluations are preserved but marked as belonging to an archived project.
- Project count per team is enforced by tier limits (Free: 2, Team: 10, Platform: 25, Enterprise: unlimited).

## Document Structure

```
{
  _id, organizationId, teamId,
  name, slug, description,
  status: "active" | "archived",
  createdBy,
  createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/project/project.schema.ts` | Interfaces for Project document and input types |
| `apps/control-plane/src/lib/modules/project/project.repository.ts` | Data access for projects collection (scoped to orgId + teamId) |
| `apps/control-plane/src/lib/modules/project/project.service.ts` | Name uniqueness validation, tier limit enforcement |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/[teamId]/projects/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/[teamId]/projects/[projectId].ts` | GET detail, PUT update, DELETE archive |

## System Use Cases

- **SYS-8:** Create Project
- **UC-1.3:** Create and Manage Presets (presets belong to projects)
- **UC-1.6:** Upload and Manage Golden Datasets (datasets belong to projects)
- **UC-1.7:** Run Custom Evaluation (evaluations belong to projects)
