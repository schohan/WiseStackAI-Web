# Module: Auth (Better Auth)

## Responsibility

Handles user registration, login, session management, and social OAuth via Better Auth.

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
| `src/lib/auth.ts` | Better Auth server instance (`getAuth()`, lazy-initialized) |
| `src/lib/auth-client.ts` | Better Auth client instance for browser-side auth calls |
| `src/lib/auth-state.svelte.ts` | Svelte 5 reactive auth state (runes-based) |
| `src/pages/api/auth/[...all].ts` | Astro catch-all API route forwarding to Better Auth |

## System Use Cases

- **SYS-1:** Bootstrap Superadmin Account (first user creation)
- **SYS-7:** Invite & Onboard User (registration flow for invited users)
