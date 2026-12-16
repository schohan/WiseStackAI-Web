# Module: Auth

## Purpose

Sign-up, sign-in, sessions, password reset and social login, through Better Auth. Users are global; tenancy comes from `memberships`.

## What it does

- Email and password sign-up and sign-in. Passwords are hashed with scrypt (Better Auth's default, `better-auth/crypto`). The superadmin seed and the password service use the same `hashPassword`. Password policy: 8–128 characters (`lib/modules/auth/password.service.ts`).
- Social login with Google, GitHub and X, each on only when its `*_CLIENT_ID` and `*_CLIENT_SECRET` are set (`lib/config.ts`).
- Server-side, cookie-based sessions stored in MongoDB.
- Password reset: Better Auth's `sendResetPassword` sends the link with `sendPasswordResetLinkEmail` (`lib/shared/email/password-email.ts`). Reset revokes all sessions; `notifyPasswordResetComplete` then audits it and sends a "password changed" email. Page: `pages/reset-password.astro`.
- Change own password: `POST /api/user/password` (current password required). Org admins can set a member's password; see [membership](./membership.md).
- Email verification is wired to a no-op (`lib/shared/email/mock-email-verification.service.ts`) and is not sent on sign-up.
- All email goes through `sendEmail` (`lib/shared/email/send-email.ts`): Resend when `USE_REAL_EMAIL_SERVICE` is on, else printed to the server console.
- Sign-up invite guard: a `user.create` hook (`enforcePendingInviteOnSignup`, `lib/modules/invites/signup-guard.ts`) blocks sign-up for an email with a pending invite unless the sign-up carries that invite's token, and blocks a sign-up whose invite token belongs to another email or a dead invite. See [invite](./invite.md).
- Sign-in rate limits are counted in the `rateLimits` collection, so all web replicas share one count.
- Extra user fields: `timezone`, `locale`, `theme`, `deletedAt`.
- Account delete and restore: `POST /api/account/delete` soft-deletes (sets `deletedAt`, revokes sessions). `requireAuth` rejects a deleted user. `POST /api/account/restore` clears it.
- API-key bearer auth shares `requireAuth`; see [api-key](./api-key.md).
- In production `getAuth()` throws if `BETTER_AUTH_SECRET` is missing or the default.

## Access

`/api/auth/*` is public. Every other route calls `requireAuth` or `optionalAuth` (`lib/middleware/auth.ts`), then RBAC. Roles and permissions are not listed here: see the generated [permission inventory](./rbac/permission-and-flag-inventory.md) and the [roles and access runbook](../runbooks/05-roles-and-access.md). For example, `org_member` holds `team.create`, and teams are managed at `/app/teams`.

## Data

Better Auth uses `usePlural: true`, so the collections are `users`, `sessions`, `accounts` and `verifications` (`AUTH_COLLECTIONS` in `lib/modules/auth/auth.schema.ts`), plus `rateLimits`.

## Routes

| Route | Notes |
| --- | --- |
| `/api/auth/*` (`pages/api/auth/[...all].ts`) | Better Auth catch-all; adds CORS for trusted origins; sign-out redirects to `/` |
| `POST /api/user/password` | Change own password |
| `POST /api/account/delete`, `POST /api/account/restore` | Soft delete and restore |

Pages: `pages/login.astro`, `pages/register.astro`, `pages/reset-password.astro`, `pages/invites/[token].astro`.

## Code map

| Path | Role |
| --- | --- |
| `lib/auth.ts` | Better Auth instance (`getAuth()`), hooks, reset and verification wiring |
| `lib/auth-client.ts` | Browser client |
| `lib/auth-state.svelte.ts` | Svelte auth state |
| `lib/middleware/auth.ts` | `requireAuth`, `optionalAuth` |
| `lib/modules/auth/auth.schema.ts` | Document types, `AUTH_COLLECTIONS` |
| `lib/modules/auth/password.service.ts` | Password policy, set password, revoke sessions, password audit |
| `lib/shared/email/` | `send-email.ts`, `password-email.ts`, `invitation-email.ts`, verification mock |
| `lib/db/seeds/002-superadmin.ts` | Superadmin bootstrap |

## Not built

- Real email verification.
- SSO (SAML or OIDC for enterprises).
- MFA.
