# Runbook: User invite and onboarding

## What and when

An org admin invites people by email with a role. The invitee opens the link, signs up or signs in, and joins the org. Needs `member.invite`.

## Code path

1. UI: the onboarding Invite step, or `src/pages/app/members.astro`.
2. `src/pages/api/orgs/[orgId]/invites/index.ts` (POST) → `InviteService.createInvite` in `src/lib/modules/invites/invite.service.ts`.
   - The seat limit is checked first. A seat is a person: active members plus pending, unexpired invites.
   - The invite gets a random token and expires in 7 days (`INVITE_EXPIRY_MS` in `src/lib/modules/invites/invite.repository.ts`).
   - The email goes out through `src/lib/shared/email/invitation-email.ts`; the outcome is stored as `delivery` on the invite.
   - Wording: an `org_admin` invite from a superadmin reads as a tenant invite ("Your workspace is ready") and names no sender; any other invite names the inviter, the team if any, and the access in plain words, never the role slug. Every email uses the shared layout in `src/lib/shared/email/layout.ts`.
3. The invitee opens `src/pages/invites/[token].astro`. Signed out, they go to sign-up, or to sign-in with the email filled in when an account already uses that email (`signedOutInviteDestination` in `src/lib/modules/invites/invite.service.ts`). That case is usually a removed member invited again. `/register` makes the same check, so an old link to it also lands on sign-in.
4. New account: `src/pages/register.astro` takes the email from the invite (not the URL) and the form locks the field. The server enforces it too (`enforcePendingInviteOnSignup` in `src/lib/modules/invites/signup-guard.ts`): a sign-up carrying an invite token must use that invite's email, and the invite must still be pending. Anyone signing up with the invited email without the link is blocked while the invite is pending.
5. `InviteService.acceptInvite` checks expiry and that the signed-in user's email matches the invite, then makes the membership active with the invited role (`MembershipRepository.activate`). A removed member's old row for that org is brought back rather than duplicated, and they rejoin the General team; their other old team rows stay removed.
   - A signed-in person with no organization lands on `src/pages/app/no-access.astro`. If they have pending invites, it lists them with a Join button and hides "Set up your organization".
6. Resend: `src/pages/api/orgs/[orgId]/invites/[inviteId]/resend.ts` → `resendInvite` issues a new token and a new 7-day expiry. Revoke: DELETE on `src/pages/api/orgs/[orgId]/invites/[inviteId].ts`.

## Data

| Collection | Notes |
| --- | --- |
| `invites` | `token`, `expiresAt`, `acceptedAt`, `delivery.status` (`sent`, `not_sent` or `failed`) |
| `users`, `sessions`, `accounts` | Better Auth, created on sign-up |
| `memberships` | Created on accept; `status: active` |
| `auditLogs` | Invite created, resent, accepted |

## Settings

Email transport settings (see `src/lib/shared/email/`). Email verification on sign-up is off (`src/lib/auth.ts`).

## Test it

- Unit: `npx vitest run src/test/modules/invites`. `invite-signup-workflow.test.ts` runs the whole path (invite, sign-up through the link, accept, membership) through the app's own auth setup on a replica set.
- Stack: `deploy/ops smoke <env>` (mock stacks) signs a new address up through an invite via the gateway and removes it after; CI runs it on every push.
- E2E: `pnpm test:e2e org-admin.spec.ts`.
- Manual: invite `you+test@example.test` from Members, copy the link from `db.invites.findOne({email: "you+test@example.test"}).token` as `/invites/<token>`, sign up in a private window, and check that Members lists the new person.

## Debug it

- `db.invites.find({email: "<email>"}).sort({createdAt:-1})`: check `acceptedAt`, `expiresAt` and `delivery`.
- No email arrived: `delivery` records the send result. Resend, or share the link by hand.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Invite expired" | Older than 7 days | Resend (new token) |
| "This invite was sent to a different email address" (403 `INVITE_EMAIL_MISMATCH`) | They are signed in with another account | Sign out and sign in (or sign up) with the invited address |
| "User already exists" on sign-up from an invite | Their account exists (e.g. removed, then invited again) and the link predates this routing | Open the invite link again: it goes to sign-in. Or sign in, then use Join on the no-access page |
| Sign-up is blocked for this email | A pending invite exists, and they didn't come through its link | They open the invite link |
| "This invite is for a different email address" on sign-up | The sign-up used the invite link with another email (the form locks it, so a hand-made request) | Sign up with the invited address, or the admin invites the other address |
| "This invite link is no longer valid" on sign-up | The token is unknown, expired, revoked or already used | Resend the invite |
| Invite fails with a seat-limit error | The plan's seat limit is reached | Raise the plan or a per-org override (see 09) |
| Creating the account fails; the web log shows `Transaction numbers are only allowed on a replica set member or mongos`, or `MongoDB is a standalone server` | The database is a standalone `mongod`; sign-up needs a replica set | [Make it a replica set](00-new-database.md#make-it-a-replica-set), then restart the stack |
| The new member sees "no access" | They joined, but their role lacks the permission | See [roles and access](05-roles-and-access.md) |

## Undo

Revoke a pending invite on Members. To undo an accepted invite, offboard the person (see 11).
