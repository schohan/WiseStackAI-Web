# Module: Invite

## Purpose

Bring people into an organization by email: create an invite, email the link, and turn it into a membership when the person accepts.

## What it does

- Create: an org admin (or anyone with `member.invite`) invites an email with a role. Org roles: `org_admin`, `org_member`, `viewer`. Team roles (`team_admin`, `team_member`) need a `teamId`. `superadmin` cannot be invited.
- Checks on create: role and scope match, the person is not already a member, no pending invite for that email in the org, and a free seat. A seat is a person: active members plus pending, unexpired invites, against `maxSeats` from `effectiveLimitsForOrg` (`lib/features/billing/workflows/accounts/effective-limits.ts`). Over the limit gives `SeatLimitError`.
- The token is 32 random bytes (hex). Invites expire after 7 days. A TTL index on `expiresAt` (`lib/db/migrations/001-init-schema.ts`) then deletes them, accepted or not, so an expired link usually shows "not found".
- Email: the create route then calls `deliverInvite`, which sends `sendInvitationEmail` (`lib/shared/email/invitation-email.ts`) through `sendEmail`. It only really sends when `USE_REAL_EMAIL_SERVICE` is on (and `RESEND_API_KEY` is set, or `EMAIL_API_URL` points at a Resend-compatible server such as maildotnull for local testing; the key is then optional); otherwise the email is printed to the server console. The outcome (`sent`, `not_sent`, `failed`, with a reason and `lastSentAt`) is stored on the invite as `delivery` and shown on the members page. The invite exists either way.
- Resend (`resendInvite`): issues a new token and a fresh 7-day expiry, emails it again, and audits `invite.resend`. The old link stops working.
- Revoke deletes the invite (`invite.revoke`).
- Accept: `acceptInvite` checks the token, that it is not accepted or expired, and that the signed-in user's email is the invited address (case-insensitive; otherwise 403 `INVITE_EMAIL_MISMATCH`). It then creates the membership through `MembershipRepository`, adds the default team membership for org-scoped roles, marks the invite accepted and audits `member.accept`. Create is audited as `member.invite`.
- Invite page `pages/invites/[token].astro`:
  - signed out with a valid invite: redirects to `/login?redirect=/invites/[token]&email=...` when an account already uses the email (a removed member invited again), otherwise to `/register?email=...&invite=...`;
  - signed in: `components/invites/AcceptInvite.svelte` accepts automatically on load, then goes to `/app`;
  - otherwise shows "not found", "expired" or "already accepted".
- Register (`src/marketing/components/RegisterForm.svelte`) sends the token in the `x-invite-token` header, then accepts the invite after sign-up. Existing users use `/login?redirect=/invites/[token]`.
- Sign-up guard: `enforcePendingInviteOnSignup` (`lib/modules/invites/signup-guard.ts`, run from a Better Auth hook in `lib/auth.ts`) ties an invite to its email. A sign-up that carries an invite token must use that invite's email and the invite must be pending; otherwise it is refused. A sign-up without a token is refused for an email with a pending invite. This stops anyone with the link from signing up under another address, and an invited person from creating a separate org by accident. `/register` reads the email from the invite, not the `email` query parameter, and the form shows it read-only.

## Access

| Route | Check |
| --- | --- |
| Org invite routes | `requirePermission(..., "member.invite")` |
| `GET /api/invites/[token]` | Public; returns public invite details |
| `POST /api/invites/[token]` | `requireAuth`; the signed-in user's email must match the invite |

The token alone is not enough: someone else signed in with the link gets `INVITE_EMAIL_MISMATCH`.

## Data

`invites`: `organizationId`, `teamId`, `email` (lowercase), `role`, `token`, `invitedBy`, `expiresAt`, `acceptedAt`, `acceptedBy`, `delivery`, `createdAt`. Writes `memberships` on accept.

## Routes

Folder: `pages/api/orgs/[orgId]/invites/`.

| Method | Route | Permission |
| --- | --- | --- |
| GET | `/api/orgs/[orgId]/invites` | `member.invite` |
| POST | `/api/orgs/[orgId]/invites` | `member.invite` |
| DELETE | `/api/orgs/[orgId]/invites/[inviteId]` | `member.invite` |
| POST | `/api/orgs/[orgId]/invites/[inviteId]/resend` | `member.invite` |
| GET, POST | `/api/invites/[token]` (`pages/api/invites/[token].ts`) | Public / signed in |

## Code map

| Path | Role |
| --- | --- |
| `lib/modules/invites/invite.service.ts` | Create, deliver, resend, revoke, accept, seat check |
| `lib/modules/invites/invite.repository.ts` | `invites` access, token and expiry |
| `lib/modules/invites/invite.schema.ts` | Document, roles, errors, `INVITE_TOKEN_HEADER` |
| `lib/modules/invites/signup-guard.ts` | Sign-up guard |
| `lib/shared/email/invitation-email.ts` | Invite email |

Runbook: [user invite and onboarding](../runbooks/04-user-invite-and-onboarding.md).

## Not built

- A decline action that tells the inviter (invites just expire).
