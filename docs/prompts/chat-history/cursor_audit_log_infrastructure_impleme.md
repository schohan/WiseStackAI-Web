# Audit log infrastructure implementation
_Exported on 2/18/2026 at 17:24:46 EST from Cursor (2.4.27)_

---

**User**

Run these instructions
----
Task 1.4 — Initialize Audit Log Infrastructure
Implements: SYS-12 (Initialize Audit Log Infrastructure)

What gets built:

Audit module at src/lib/modules/audit/
Audit log schema, repository, and helper functions
Context files to attach:

docs/04-llm-context/system-summary.md
docs/04-llm-context/coding-standards.md
docs/00-platform/use-cases-system.md (SYS-12 section)
docs/03-modules/audit/module-context.md
Prompt
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
- docs/00-platform/use-cases-system.md (SYS-12: Initialize Audit Log Infrastructure)
- docs/03-modules/audit/module-context.md

## Task
Implement SYS-12: Initialize Audit Log Infrastructure for the WiseStackAI platform.

### What to generate

1. **Schema** at `src/lib/modules/audit/audit.schema.ts`
   - Interface for AuditLogEntry:
     { _id, organizationId, actor: { userId, type: "user"|"system"|"apikey" },
       action, resourceType, resourceId, before, after,
       metadata: { ip, userAgent, correlationId }, timestamp }
   - Type for AuditAction (string union or enum of known actions: "user.create", "team.create", etc.)
   - Collection name constant: "auditLogs"

2. **Repository** at `src/lib/modules/audit/audit.repository.ts`
   - Constructor takes Db (audit logs can be org-scoped or system-scoped)
   - Methods:
     log(entry): insert one audit entry — append only, no update/delete
     findByOrg(orgId, options: { from?, to?, action?, actorId?, limit, offset }): paginated query
     findByResource(orgId, resourceType, resourceId): all entries for a resource
   - All queries on org-scoped entries include organizationId

3. **Helper** at `src/lib/modules/audit/audit.helper.ts`
   - `createAuditEntry(params)` — convenience function that constructs a full AuditLogEntry from request context
   - Extracts IP from `x-forwarded-for` header, user agent from headers
   - Generates a correlation ID if not provided
   - Used by API routes and middleware to log actions consistently

### Constraints
- Audit logs are append-only: no update or delete operations
- Use MongoDB native driver
- Every entry includes timestamp (server-side, not client-provided)
- Follow coding-standards.md patterns

---

**Cursor**

Let me read all the context files first.

Now let me examine the existing module code for patterns to follow.

Let me also check if there are any existing test files to understand test patterns.

Good, I've read all the context. Now let me create the audit module files. I'll start with the schema.

Now let me check for linter errors on all three files.

All clean. Let me do a quick TypeScript check to be thorough.

All three files pass TypeScript strict checking with zero errors. Here's a summary of what was built:

---

### `src/lib/modules/audit/audit.schema.ts`

- **`AUDIT_LOGS_COLLECTION`** — collection name constant (`"auditLogs"`)
- **`AuditActorType`** — `"user" | "system" | "apikey"`
- **`AuditActor`** — interface with `userId` and `type`
- **`AUDIT_ACTIONS`** / **`AuditAction`** — `as const` array and derived union type covering auth events, org/team/project/preset/dataset/evaluation CRUD, membership lifecycle, compliance, billing, API key lifecycle, system config, roles & permissions, and user management
- **`AuditMetadata`** — `{ ip, userAgent, correlationId }`
- **`AuditLogEntry`** — full document interface with `_id`, `organizationId`, `actor`, `action`, `resourceType`, `resourceId`, `before`, `after`, `metadata`, `timestamp`
- **`CreateAuditLogInput`** — insert input (no `_id` or `timestamp` — those are server-generated)
- **`AuditLogQueryOptions`** — paginated query params (`from`, `to`, `action`, `actorId`, `limit`, `offset`)

### `src/lib/modules/audit/audit.repository.ts`

- **`AuditLogRepository`** class — constructor takes `Db` (not org-scoped, since audit can be system-wide or org-scoped)
- **`log(input)`** — append-only insert; stamps `timestamp` server-side. No update or delete methods.
- **`findByOrg(orgId, options)`** — paginated query filtered by `organizationId`, with optional date range, action, and actor filters. Results sorted newest-first.
- **`findByResource(orgId, resourceType, resourceId)`** — returns all audit entries for a specific resource within an org, sorted newest-first.

### `src/lib/modules/audit/audit.helper.ts`

- **`createAuditEntry(params)`** — convenience function that constructs a `CreateAuditLogInput` from request context:
  - Extracts the client IP from `x-forwarded-for` (first entry) or `x-real-ip`, falling back to `"unknown"`
  - Reads `user-agent` from headers
  - Auto-generates a `correlationId` via `crypto.randomUUID()` if none is provided
  - Normalizes `before`/`after` to `null` when not supplied

### Design decisions

- `organizationId` is `ObjectId | null` to support system-level events (e.g., superadmin bootstrap) that have no org context
- The repository intentionally exposes **no** `update` or `delete` methods — audit logs are append-only per SYS-12 invariants
- The `AuditAction` type uses `as const` + index access (same pattern as `PermissionKey` in the RBAC schema) for compile-time safety while staying extensible

