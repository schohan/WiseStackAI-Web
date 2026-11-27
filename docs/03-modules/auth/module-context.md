# Module: Auth (Better Auth)

## Responsibility

Handles user registration, login, session management, and social OAuth via Better Auth.

## Roles and module access

All application roles and their access to each module. Access is enforced by RBAC (`requirePermission` / `requireSuperadmin`) on API routes. Auth routes are public; all other modules require an authenticated user and the indicated access.

| Role | Scope | Auth | Admin | Organization | Team | Membership | Invite | Project | Preset | Dataset | Evaluation | Model registry | Billing | Audit | System config | API key |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **superadmin** | System | Session | **Full** | **Full** | **Full** | **Full** | **Full** | **Full** | **Full** | **Full** | **Full** | **Full** | **Full** | **Full** | **Full** | **Full** |
| **org_admin** | Organization | Session | — | **Manage** | **Manage** | **Manage** | **Manage** | — | Read | — | — | — | **Manage** | Read | — | **Manage** |
| **org_member** | Organization | Session | — | — | Read | — | — | Create, Read | Read | — | — | Browse | — | Read | — | — |
| **team_admin** | Team | Session | — | — | — | — | Invite | Create, Update, Delete | Create, Read, Update | Create, Update | Run | — | — | — | — | — |
| **team_member** | Team | Session | — | — | — | — | — | Create, Read, Update | Create, Read | Create, Read | Run, Read | — | — | — | — | — |
| **viewer** | Organization | Session | — | — | — | — | — | Read | Read | Read | Read | — | Read | Read | — | — |

**Legend**

- **Full** — All actions (create, read, update, delete, manage, configure as applicable).
- **Manage** — Create, update, delete, invite, or configure as defined for that module (e.g. org settings, teams, members, invites, billing, API keys).
- **Read** — View/list only.
- **Browse** — Read-only access to the global model registry.
- **Invite** — Can invite users to the team (team_admin).
- **—** — No access (no permission for that module).

**Notes**

- **Auth**: No permission required; routes are public. “Session” means the role applies when the user is authenticated (session or API key).
- **Admin**: Only **superadmin** can access `/api/admin/*` and `/api/superadmin/*` (tenant management, users, config, health, setup, admin model registry, admin billing).
- **Organization**: Org-level settings and org CRUD; **org_admin** can manage. **org_member** and **viewer** have no org.manage/org.view; they access org context via membership.
- **Team / Project / Preset / Dataset / Evaluation**: Effective permissions are the **union** of org-level and team-level roles. For example, an **org_member** with a **team_admin** membership in a team has both org_member and team_admin permissions for that org.
- **Model registry**: **org_member** has **Browse** (model.browse); **superadmin** has **Full** (model.manage) via Admin routes.
- **System config**: Platform-wide settings; **superadmin** only (system.configure).
- Role definitions and permission mappings: `apps/control-plane/src/lib/modules/rbac/rbac.schema.ts` (`ROLE_DEFINITIONS`). Seeds: `001-rbac.ts`, `007-rbac-preset-read.ts`.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| ALL | `/api/auth/*` | Better Auth catch-all route — handles sign-up, sign-in, sign-out, OAuth callbacks, session refresh, email verification |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `user` | Read/Write | User accounts (managed by Better Auth) |
| `session` | Read/Write | Server-side sessions (managed by Better Auth) |
| `account` | Read/Write | OAuth account links (managed by Better Auth) |
| `verification` | Read/Write | Email verification tokens (managed by Better Auth) |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| MongoDB (via `mongodbAdapter`) | Persistent storage for auth collections |
| Identity Providers (Google, GitHub, X) | OAuth/OIDC social login |

## Permissions Required

None — auth routes are public (unauthenticated users must be able to register and log in). Session validation is used by other modules' middleware, not enforced on auth routes themselves.

## Invariants

- Passwords are hashed internally by Better Auth (bcrypt).
- Sessions are server-side, cookie-based. No JWTs exposed to the client.
- Token secret is sourced from `BETTER_AUTH_SECRET` environment variable.
- The `user` collection is global (not tenant-scoped). Users can belong to multiple organizations via memberships.
- Social OAuth providers: Google, GitHub, X (Twitter). Enterprise SAML/OIDC is a Tier 3 feature.
- Better Auth manages its own collection schemas — the application extends the user model with platform-specific fields.

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/auth.ts` | Better Auth server instance (`getAuth()`, lazy-initialized) |
| `apps/control-plane/src/lib/auth-client.ts` | Better Auth client instance for browser-side auth calls |
| `apps/control-plane/src/lib/auth-state.svelte.ts` | Svelte 5 reactive auth state (runes-based) |
| `apps/control-plane/src/pages/api/auth/[...all].ts` | Astro catch-all API route forwarding to Better Auth |

## System Use Cases

- **SYS-1:** Bootstrap Superadmin Account (first user creation)
- **SYS-7:** Invite & Onboard User (registration flow for invited users)
