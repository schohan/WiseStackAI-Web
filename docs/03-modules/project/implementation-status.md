# Module: Project — Implementation Status

## Overview

The Project module manages project workspaces within teams for organizing presets, golden datasets, evaluations, and decision history. Projects are scoped to `organizationId` + `teamId`. All five public API operations (list, create, get, update, archive) are implemented. Tier limits (projects per team) are enforced per org plan. Audit logging covers create, update, and archive. List and get operations return project stats (presetCount, datasetCount, evaluationCount).

## Implementation Status: Implemented (with minor gaps)

## Implemented Capabilities

- **List projects** — `GET /api/orgs/:orgId/teams/:teamId/projects` returns all projects in a team (active and archived) with `presetCount`, `datasetCount`, `evaluationCount`
- **Create project** — `POST` with `name` (required) and `description` (optional); validates name uniqueness within team, enforces tier limits, generates slug, audits
- **Get project** — `GET /api/orgs/:orgId/teams/:teamId/projects/:projectId` returns single project with stats
- **Update project** — `PUT` with `name` and/or `description`; validates name uniqueness, audits
- **Archive project (soft delete)** — `DELETE` sets `status: "archived"`; only active projects can be archived; audits
- **Name uniqueness** — Slug derived from name; `findBySlugInTeam` enforces uniqueness within team
- **Tier limits** — `TIER_PROJECT_LIMITS`: Free 2, Team 10, Platform 25, Enterprise unlimited; enforced on create via `checkProjectLimit`
- **Document structure** — Matches design: `_id`, `organizationId`, `teamId`, `name`, `slug`, `description`, `status`, `createdBy`, `createdAt`, `updatedAt`
- **Permissions** — `project.create`, `project.read`, `project.update`, `project.delete` enforced on all routes
- **Audit logging** — `project.create`, `project.update`, `project.delete` logged via AuditLogRepository
- **Team validation** — Routes validate team exists and belongs to org before any project operation
- **Org validation** — `resolveTenantContext` validates org exists and user has membership (or is superadmin)

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/orgs/:orgId/teams/:teamId/projects` | Yes | project.read | List projects in team (with preset/dataset/evaluation counts) |
| POST | `/api/orgs/:orgId/teams/:teamId/projects` | Yes | project.create | Create project (name, description) |
| GET | `/api/orgs/:orgId/teams/:teamId/projects/:projectId` | Yes | project.read | Get project details with stats |
| PUT | `/api/orgs/:orgId/teams/:teamId/projects/:projectId` | Yes | project.update | Update project name/description |
| DELETE | `/api/orgs/:orgId/teams/:teamId/projects/:projectId` | Yes | project.delete | Archive project (soft delete) |

## Code Structure

| File | Purpose |
|------|---------|
| `apps/control-plane/src/lib/modules/project/project.schema.ts` | `ProjectDocument`, `CreateProjectInput`, `UpdateProjectInput`, `ProjectStatus`, `TIER_PROJECT_LIMITS`, `ProjectNameConflictError`, `ProjectNotFoundError`, `ProjectLimitError` |
| `apps/control-plane/src/lib/modules/project/project.repository.ts` | `findByTeam`, `findById`, `findBySlugInTeam`, `create`, `update`, `archive`, `countByTeam`; all queries scoped to `organizationId` |
| `apps/control-plane/src/lib/modules/project/project.service.ts` | `createProject`, `updateProject`, `archiveProject`, `listProjects`, `getProject`; name uniqueness, tier limits, audit logging |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/[teamId]/projects/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/[teamId]/projects/[projectId].ts` | GET detail, PUT update, DELETE archive |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|------|
| **SYS-8: Create Project** | Supported | POST create with name, description; name uniqueness, tier limits enforced |
| **Org Admin Flow 3.1: Create a Team** | Supported | Team creation precedes project creation; projects belong to teams |
| **AI/ML Engineer Flow 2.1: Create and Manage a Preset** | Supported | Presets belong to projects; `preset.projectId` optional; PresetManager accepts `projectId` |
| **AI/ML Engineer Flow 3.1: Upload and Manage Golden Datasets** | Supported | Datasets belong to projects; `goldenDatasets.projectId`; DatasetManager accepts `projectId` |
| **AI/ML Engineer Flow 3.2: Run Custom Evaluation** | Supported | Evaluations belong to projects; `evaluations.projectId`; list/create accept `projectId` |
| **AI/ML Engineer Flow 4.2: View Decision History** | Supported | Decisions linked to evaluations; evaluations scoped by project |
| **AI/ML Engineer Flow 6.5: Switch Team Context and Work in Team Workspace** | Supported | Projects are team-scoped; list/get filter by team |

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|----------------|-----|
| **Archived projects are read-only** | `updateProject` does not check `status` | PUT can modify archived projects. Design: "Archived projects are read-only." Implementation allows update on archived. |
| **Organization module: Validates orgId exists and is active** | `resolveTenantContext` checks org exists and user membership | Does not validate `org.status === "active"`. Suspended/deactivated orgs may still allow project operations. |
| **SYS-8: Initializes empty containers** | No explicit container creation | Design: "Initializes empty containers for the project: presets list, datasets list, evaluations list, decision history." Implementation creates only the project document. Presets, datasets, evaluations are created on demand in separate collections with `projectId`. No functional gap—project is ready to receive child resources. |
| **List filter by status** | `listProjects` returns all (active + archived) | Design does not specify filtering. Implementation returns both. Acceptable—users can view archived projects. Optional enhancement: query param `?status=active` to filter. |

## Integration Points

- **Organization module** — `resolveTenantContext` validates org exists; `organizations.plan` used for tier limits in `checkProjectLimit`
- **Team module** — Routes validate team exists via `TEAMS_COLLECTION` before project operations
- **Billing module** — Tier limits (`maxProjectsPerTeam`) enforced via `organizations.plan` and `TIER_PROJECT_LIMITS`; no direct BillingService/BillingRepository call
- **Audit module** — `ProjectService` uses `AuditLogRepository` and `createAuditEntry` for `project.create`, `project.update`, `project.delete`
- **Presets** — `presets.projectId`; PresetManager, preset API accept `projectId`; `listProjects`/`getProject` count presets per project
- **Golden datasets** — `goldenDatasets.projectId`; DatasetManager, datasets API accept `projectId`; project stats include `datasetCount`
- **Evaluations** — `evaluations.projectId`; evaluations API accepts `projectId` for list/create; project stats include `evaluationCount`
- **RBAC** — `project.create`, `project.read`, `project.update`, `project.delete` in `rbac.schema.ts`; `requirePermission` used on all routes

## Enhancement Context

- **Archived read-only enforcement** — Add `if (before.status === "archived") throw new Error(...)` in `updateProject` to block updates on archived projects.
- **Org status check** — Extend `resolveTenantContext` (or add a separate check) to reject requests when `org.status !== "active"`.
- **List filter** — Optional `?status=active` or `?status=archived` query param for `GET` list.
- **Restore archived** — Design does not specify unarchive; current implementation has no restore. Could add `PUT .../restore` or `status: "active"` update with appropriate permission.
- **Unique index** — Design invariant "Project name must be unique within a team" is enforced via slug uniqueness in application code (`findBySlugInTeam`). Consider compound unique index `(teamId, slug)` for database-level enforcement.
