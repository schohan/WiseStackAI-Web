# Module: Project — Implementation Status

## Overview

The Project module manages projects. A project owns its datasets, prompts, Quick Compares, benchmarks, approved models, and decision history; it has no scenario (each benchmark and Quick Compare picks one). Projects are scoped to `organizationId`, with `teamId` null for org-level projects. List, create, get, update (including archive/unarchive via `status`), delete, and clone are implemented. Tier limits (`maxProjects` per org) are enforced per plan. Audit logging covers create, update, and delete.

## Implementation Status: Implemented (with minor gaps)

## Implemented Capabilities

- **List projects** — `GET /api/orgs/:orgId/projects` returns the projects the caller can see (by visibility and team), active and archived
- **Create project** — `POST` with `name` (required), `description`, `teamId`, `visibility`, `requirements`; validates name uniqueness within team (or org), enforces tier limits, audits
- **Get project** — `GET /api/orgs/:orgId/projects/:projectId`
- **Update project** — `PUT` with name, description, requirements, visibility, teamId, or status; validates name uniqueness, audits
- **Delete project** — `DELETE` removes the project; blocked while benchmarks are running, queued, or monitoring (`ProjectDeleteBlockedError`)
- **Clone, owner, default prompt, drift watch, match, recommendations, approvals** — sub-routes under `/api/orgs/:orgId/projects/:projectId/*`
- **Tier limits** — `TIER_PROJECT_LIMITS` from billing `TIER_LIMITS.*.maxProjects`; enforced on create and clone via `checkProjectLimit`
- **Permissions** — `project.create`, `project.read`, `project.update`, `project.delete`
- **Audit logging** — `project.create`, `project.update`, `project.delete` logged via AuditLogRepository
- **Org validation** — `resolveTenantContext` validates org exists and user has membership (or is superadmin)

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/orgs/:orgId/projects` | Yes | project.read | List projects |
| POST | `/api/orgs/:orgId/projects` | Yes | project.create | Create project |
| GET | `/api/orgs/:orgId/projects/:projectId` | Yes | project.read | Get project details |
| PUT | `/api/orgs/:orgId/projects/:projectId` | Yes | project.update | Update project (including archive) |
| DELETE | `/api/orgs/:orgId/projects/:projectId` | Yes | project.delete | Delete project |
| POST | `/api/orgs/:orgId/projects/:projectId/clone` | Yes | project.create | Clone project |

## Code Structure

| File | Purpose |
|------|---------|
| `apps/control-plane/src/lib/modules/projects/project.schema.ts` | `ProjectDocument`, `CreateProjectInput`, `UpdateProjectInput`, `ProjectStatus`, `ProjectVisibility`, `TIER_PROJECT_LIMITS`, errors |
| `apps/control-plane/src/lib/modules/projects/project.repository.ts` | `findAccessible`, `findById`, `findByNameInTeam`, `findByNameInOrg`, `create`, `update`, `delete`, `countByOrg`, `setPinnedPrompt`; all queries scoped to `organizationId` |
| `apps/control-plane/src/lib/modules/projects/project.service.ts` | `createProject`, `updateProject`, `deleteProject`, `listProjects`, `getProject`, `cloneProject`, `matchProjectToModels` |
| `apps/control-plane/src/pages/api/orgs/[orgId]/projects/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/projects/[projectId].ts` | GET detail, PUT update, DELETE |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|------|
| **SYS-8: Create Project** | Supported | POST create; name uniqueness, tier limits enforced |
| **AI/ML Engineer Flow 3.1: Upload and Manage Golden Datasets** | Supported | Datasets require `projectId` and follow the project's access |
| **AI/ML Engineer Flow 3.2: Run Custom Benchmark** | Supported | Benchmarks belong to projects; `benchmarks.projectId` |
| **AI/ML Engineer Flow 4.2: View Decision History** | Supported | Decisions linked to benchmarks; benchmarks scoped by project |

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|----------------|-----|
| **Archived projects are read-only** | `updateProject` does not check `status` | PUT can modify archived projects. |
| **Organization module: Validates orgId exists and is active** | `resolveTenantContext` checks org exists and user membership | Does not validate `org.status === "active"`. Suspended/deactivated orgs may still allow project operations. |
| **SYS-8: Initializes empty containers** | No explicit container creation | Implementation creates only the project document. Datasets, prompts, and benchmarks are created on demand in separate collections with `projectId`. No functional gap—project is ready to receive child resources. |
| **List filter by status** | `listProjects` returns all (active + archived) | Design does not specify filtering. Implementation returns both. Acceptable—users can view archived projects. Optional enhancement: query param `?status=active` to filter. |

## Integration Points

- **Organization module** — `resolveTenantContext` validates org exists; `organizations.plan` used for tier limits in `checkProjectLimit`
- **Billing module** — `maxProjects` from `TIER_LIMITS` via `TIER_PROJECT_LIMITS`
- **Audit module** — `ProjectService` uses `AuditLogRepository` and `createAuditEntry` for `project.create`, `project.update`, `project.delete`
- **Golden datasets and prompts** — require `projectId`; names are unique per project; hidden projects return 404
- **Benchmarks and Quick Compare** — store `projectId`; reject a dataset or prompt from another project
- **RBAC** — `project.create`, `project.read`, `project.update`, `project.delete`; `requirePermission` used on routes

## Enhancement Context

- **Archived read-only enforcement** — Add `if (before.status === "archived") throw new Error(...)` in `updateProject` to block updates on archived projects.
- **Org status check** — Extend `resolveTenantContext` (or add a separate check) to reject requests when `org.status !== "active"`.
- **List filter** — Optional `?status=active` or `?status=archived` query param for `GET` list.
- **Unique index** — Name uniqueness is enforced in application code (`findByNameInTeam` / `findByNameInOrg`). Consider a database unique index.
