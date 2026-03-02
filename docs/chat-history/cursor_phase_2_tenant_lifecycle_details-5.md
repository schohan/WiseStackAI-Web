# Phase 2 tenant lifecycle details
_Exported on 2/22/2026 at 01:19:19 EST from Cursor (2.4.27)_

---

**User**

@phase-2-tenant-lifecycle.md (354-428) 

---

**Cursor**

I'll implement Task 2.5 — Project Module. Let me start by reading the context files to understand the patterns and conventions.

Now I have a clear picture of the patterns. Let me also check the audit helper and the organization schema import, then start implementing.

Let me check the audit schema for the `AuditAction` type and the tenant-context middleware.

I have all the context. The existing team module is a perfect reference. The audit schema already includes `project.create`, `project.update`, and `project.delete` actions, and the org schema already defines `maxProjectsPerTeam` tier limits. I'll use the singular `project/` directory to match the module-context doc.

Let me create all four files now.

Now the API routes. I need to check how the team API imports resolve relative paths since the project routes are one level deeper.

Now let me verify the build and check for lint errors.

Zero linter errors on the new files. The 7 TypeScript errors are all pre-existing in `src/test/modules/audit/audit.test.ts` — not related to this change.

Here's a summary of what was implemented:

---

**Task 2.5 — Project Module (SYS-8)** is complete. Five files created:

### Schema — `src/lib/modules/project/project.schema.ts`
- `ProjectDocument` interface with `_id`, `organizationId`, `teamId`, `name`, `slug`, `description?`, `status`, `createdBy`, timestamps
- `CreateProjectInput` and `UpdateProjectInput` input types
- `TIER_PROJECT_LIMITS` matching the spec (free: 2, team: 10, platform: 25, enterprise: unlimited)
- Typed error classes: `ProjectNameConflictError`, `ProjectNotFoundError`, `ProjectLimitError`

### Repository — `src/lib/modules/project/project.repository.ts`
- Constructor takes `Db` + `orgId` for tenant scoping
- `findByTeam(teamId, options?)` — paginated list with optional status filter
- `findById(id)` — scoped to org
- `findBySlugInTeam(teamId, slug)` — for name uniqueness check
- `create(teamId, input, slug, createdBy)` — inserts with full tenant context
- `update(id, input, newSlug?)` — partial update
- `archive(id)` — sets status to `"archived"` (only if currently active)
- `countByTeam(teamId)` — counts active projects for tier limit enforcement

### Service — `src/lib/modules/project/project.service.ts`
- `createProject` — validates name uniqueness via slug, checks tier limit, creates, audit logs
- `updateProject` — validates existence, re-checks slug uniqueness on rename, audit logs
- `archiveProject` — soft-delete to `"archived"` status, audit logs
- `listProjects(teamId)` — returns projects with `presetCount`, `datasetCount`, `evaluationCount` stats
- `getProject(projectId)` — single project with stats

### API Routes
- **`src/pages/api/orgs/[orgId]/teams/[teamId]/projects/index.ts`**
  - `GET` — list projects (requires `project.read`), validates team exists in org
  - `POST` — create project (requires `project.create`), validates body, returns 201/409/403

- **`src/pages/api/orgs/[orgId]/teams/[teamId]/projects/[projectId].ts`**
  - `GET` — project detail with stats (requires `project.read`)
  - `PUT` — update name/description (requires `project.update`), returns 200/404/409
  - `DELETE` — archive project (requires `project.delete`), returns 204/404

All routes follow the established middleware chain: `requireAuth` → `resolveTenantContext` → `requirePermission` → validate team → execute.

