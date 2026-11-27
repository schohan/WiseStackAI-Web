# Module: Auth -- Implementation Status

## Overview

Better Auth is integrated for user registration, login, session management, and social OAuth (Google, GitHub, X). Server-side sessions are cookie-based with MongoDB persistence. Session validation is used by middleware and protected pages; auth routes themselves are public.

## Implementation Status: Implemented (gaps addressed)

## Implemented Capabilities

- **Email/password sign-up and sign-in** — `authClient.signUp.email()` and `authClient.signIn.email()` via Better Auth
- **Social OAuth** — Google, GitHub, X (Twitter) when `GOOGLE_*`, `GITHUB_*`, `X_*` env vars are set
- **Sign-out** — POST to `/api/auth/sign-out` with redirect to `/` after sign-out
- **Server-side session management** — Cookie-based sessions stored in MongoDB via Better Auth
- **Session retrieval** — `getAuth().api.getSession({ headers })` for server-side checks; `authClient.getSession()` for client
- **MongoDB adapter** — `mongodbAdapter` with `usePlural: true` (collections: `users`, `sessions`, `accounts`, `verifications`)
- **CORS** — Trusted origins from `BETTER_AUTH_URL` and `BETTER_AUTH_TRUSTED_ORIGINS`; CORS headers applied to auth API responses
- **Auth middleware** — `requireAuth()` and `optionalAuth()` in `apps/control-plane/src/lib/middleware/auth.ts`; supports both session cookies and Bearer API key auth
- **Auth schema types** — `UserDocument`, `SessionDocument`, `AccountDocument`, `VerificationDocument`, `AUTH_COLLECTIONS` in `auth.schema.ts`; `UserDocument` extended with optional `timezone`, `locale`
- **Auth client** — `createAuthClient` with `baseURL` from `PUBLIC_BETTER_AUTH_URL` or `BETTER_AUTH_URL`
- **Auth state (Svelte 5)** — `auth-state.svelte.ts` provides `initAuthState`, `refreshAuthState`, `getAuthState`, `isAuthenticated`, `getUser`, `getSession`; used by `NavbarAuth.svelte` for session display; `initAuthState()` called on nav mount
- **Password hashing** — Better Auth uses its internal hashing (scrypt via `better-auth/crypto`); superadmin seed uses `hashPassword` from same package
- **Email verification (interface + mock)** — `IEmailVerificationService` and `MockEmailVerificationService` in `apps/control-plane/src/lib/modules/auth/`; Better Auth `emailVerification.sendVerificationEmail` wired to mock (real provider can be swapped in; `sendOnSignUp` remains disabled until email delivery is configured)
- **Platform-specific user fields** — Better Auth `user.additionalFields` for `timezone`, `locale`; `UserDocument` includes these optional fields
- **Invite flow integration** — Register page accepts `email` and `invite` query params; `RegisterForm` pre-fills email and after successful sign-up POSTs to `/api/invites/[token]` then redirects to `/app/onboarding`; invite acceptance page at `/invites/[token]` validates token, redirects unauthenticated users to `/register?email=...&invite=...`, and for authenticated users auto-accepts and redirects to `/app`; login page supports `redirect` param for post-login redirect (e.g. `/login?redirect=/invites/[token]`)
- **Production secret check** — `getAuth()` throws in production if `BETTER_AUTH_SECRET` is missing or equals the default

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| ALL | `/api/auth/*` | No | — | Better Auth catch-all: sign-up, sign-in, sign-out, OAuth callbacks, session refresh. Routes are public so unauthenticated users can register and log in. |

*Note: Better Auth exposes multiple sub-paths (e.g. `/api/auth/sign-up/email`, `/api/auth/sign-in/email`, `/api/auth/sign-out`, `/api/auth/callback/google`, etc.). All are handled by the single catch-all route.*

## Code Structure

| File | Purpose |
|------|---------|
| `apps/control-plane/src/lib/auth.ts` | Better Auth server instance; `getAuth()`, `getTrustedOrigins()`; lazy init with MongoDB adapter, `user.additionalFields` (timezone, locale), `emailVerification.sendVerificationEmail` (mock), production secret check |
| `apps/control-plane/src/lib/auth-client.ts` | Better Auth client for browser; `createAuthClient` with `baseURL` |
| `apps/control-plane/src/lib/auth-state.svelte.ts` | Svelte 5 reactive auth state (runes); `initAuthState`, `refreshAuthState`, `getAuthState`, `isAuthenticated`, `getUser`, `getSession` |
| `apps/control-plane/src/lib/modules/auth/auth.schema.ts` | TypeScript interfaces: `UserDocument` (incl. optional `timezone`, `locale`), `SessionDocument`, `AccountDocument`, `VerificationDocument`; `AUTH_COLLECTIONS` constant |
| `apps/control-plane/src/lib/modules/auth/email-verification.interface.ts` | `IEmailVerificationService` and `SendVerificationEmailParams` for email verification (real or mock) |
| `apps/control-plane/src/lib/modules/auth/mock-email-verification.service.ts` | `MockEmailVerificationService` no-op implementation; used by `auth.ts` until a real provider is wired |
| `apps/control-plane/src/pages/api/auth/[...all].ts` | Astro catch-all API route; forwards all `/api/auth/*` to `getAuth().handler`; adds CORS; redirects sign-out to `/` |
| `apps/control-plane/src/pages/invites/[token].astro` | Invite acceptance page: validates token via InviteService, redirects unauthenticated to register with email+invite, renders `AcceptInvite` for authenticated users |
| `apps/control-plane/src/components/invites/AcceptInvite.svelte` | Client component: POSTs to `/api/invites/[token]` then redirects to `/app` |
| `apps/control-plane/src/lib/middleware/auth.ts` | `requireAuth`, `optionalAuth`; session via `getAuth().api.getSession`; fallback to Bearer API key auth |
| `apps/control-plane/src/lib/config.ts` | (auth section) `auth.baseURL`, `auth.secret`, `auth.trustedOrigins`, `auth.socialProviders`; `authPublicBaseURL` for client |

## Supported Workflows

- **Login / Register (self-serve)** — Functional. `LoginForm.svelte` and `RegisterForm.svelte` use `authClient` for email and social sign-in/sign-up. Redirect to `/app` or `redirect` param (e.g. `/invites/[token]`) after success. Spec: `docs/00-product/user-stories-by-module.md` §3 (UC-1.1 onboarding).
- **Bootstrap Superadmin (SYS-1)** — Implemented via seed script `apps/control-plane/src/lib/db/seeds/002-superadmin.ts`, not the Auth module. Creates user in `users`, credential in `accounts`, membership in `memberships`. Superadmin can log in with email/password. Spec: `docs/00-product/system-use-cases.md` (SYS-1).
- **Invite & Onboard (SYS-7)** — Implemented. Invite acceptance page at `/invites/[token]` validates token; unauthenticated users are redirected to `/register?email=...&invite=...`. `RegisterForm` pre-fills email and after successful sign-up POSTs to `/api/invites/[token]` then redirects to `/app/onboarding`. Existing users can use `/login?redirect=/invites/[token]` to log in then auto-accept. Spec: `docs/00-product/user-stories-by-module.md` §3–§5; `system-use-cases.md` (SYS-7).

## Resolved Gaps (previously Design vs Implementation)

1. **Email verification** — `IEmailVerificationService` and `MockEmailVerificationService` added; Better Auth `emailVerification.sendVerificationEmail` wired to mock. Swap in a real implementation (e.g. Resend) and optionally set `sendOnSignUp: true` to enable flow.
2. **Platform-specific user fields** — `user.additionalFields` in `auth.ts` for `timezone` and `locale`; `UserDocument` extended accordingly.
3. **Auth state usage** — `NavbarAuth.svelte` uses `getAuthState()`, `initAuthState()`, `refreshAuthState()` from `auth-state.svelte.ts`; single session source for nav.
4. **Invite flow integration** — Register and invite page support email pre-fill, post-registration accept, and redirect; login supports `redirect` for invite flow.

## Integration Points

- **Middleware** — `apps/control-plane/src/lib/middleware/auth.ts` imports `getAuth`; uses `getAuth().api.getSession()` for session validation; used by `requireAuth`/`optionalAuth` across API routes.
- **Protected pages** — `apps/control-plane/src/pages/app/*.astro`, `apps/control-plane/src/pages/app/settings*.astro`, `apps/control-plane/src/pages/login.astro`, `apps/control-plane/src/pages/register.astro` import `getAuth` and call `getAuth().api.getSession()` for redirect-if-authenticated or guard logic.
- **Client components** — `RegisterForm.svelte`, `LoginForm.svelte`, `NavbarAuth.svelte` import `authClient` for sign-up, sign-in, sign-out, and session checks.
- **Superadmin seed** — `apps/control-plane/src/lib/db/seeds/002-superadmin.ts` imports `AUTH_COLLECTIONS` and `hashPassword` from `better-auth/crypto`; writes to `users` and `accounts` using Better Auth schema.
- **API key auth** — `apps/control-plane/src/lib/middleware/auth.ts` falls back to Bearer token → API key lookup when session is absent; API key module is separate.
- **Config** — `apps/control-plane/src/lib/auth.ts` imports `auth` and `isProduction` from `apps/control-plane/src/lib/config.ts`; `auth-client.ts` imports `authPublicBaseURL`.

## Enhancement Context

- **MongoDB transactions** — Enabled only in production (replica set required). Dev uses standalone MongoDB without transactions.
- **Token secret** — Must be set via `BETTER_AUTH_SECRET`; default is insecure and for dev only. In production, `getAuth()` throws if secret is missing or equals the default.
- **Social providers** — Require `*_CLIENT_ID` and `*_CLIENT_SECRET` env vars. If none are set, `socialProviders` is `undefined` and OAuth is disabled.
- **Sign-out redirect** — Custom logic in `[...all].ts` overrides Better Auth's default redirect to send users to `/` instead of the API page.
- **User collection** — Global (not tenant-scoped). Tenancy is via `memberships`; Auth does not enforce org/team context.
- **Enterprise SAML/OIDC** — Design marks as Tier 3; not implemented in Auth module.
