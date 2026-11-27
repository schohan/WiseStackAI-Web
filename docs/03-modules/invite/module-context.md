# Module: Invite

## Responsibility

Manages token-based invitation flow for onboarding users to organizations and teams.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/invites` | Create a new invite (org admin or team admin invites a user) |
| GET | `/api/invites` | List pending invites for the current org |
| GET | `/api/invites/:token` | Validate an invite token (public — used during acceptance) |
| POST | `/api/invites/:token/accept` | Accept an invite (creates membership) |
| DELETE | `/api/invites/:inviteId` | Revoke a pending invite |
| POST | `/api/invites/:inviteId/resend` | Resend an invite email |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `invites` | Read/Write | Pending and accepted invitations |
| `memberships` | Write (on accept) | Creates membership when invite is accepted |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Membership module | Creates membership on invite acceptance |
| Auth module | Registration flow for new users accepting invites |
| Email Service (external) | Sends invitation emails with token links |
| Billing module | Checks seat limits before creating invite |
| Audit module | Logs invite creation and acceptance |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `member.invite` | Create an invite |
| `member.manage` | Revoke or resend an invite |

The `GET /api/invites/:token` and `POST /api/invites/:token/accept` endpoints are public (unauthenticated for new users, authenticated for existing users).

## Invariants

- Invite tokens are cryptographically secure random strings.
- Invites expire after 7 days (TTL index on `expiresAt` handles auto-cleanup).
- A token can only be used once — acceptance sets `acceptedAt` and the invite is consumed.
- If the invitee is an existing user, they are prompted to log in, then the invite is auto-accepted.
- If the invitee is a new user, they are redirected to registration with email pre-filled. After registration, the invite is auto-accepted.
- Duplicate invites to the same email for the same org/role are rejected.
- Seat limits are checked before creating an invite (not just on acceptance).

## Document Structure

```
{
  _id, organizationId, teamId,
  email, role, token,
  invitedBy, expiresAt,
  acceptedAt, acceptedBy,
  createdAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/invite/invite.schema.ts` | Interfaces for Invite document and input types |
| `apps/control-plane/src/lib/modules/invite/invite.repository.ts` | Data access for invites collection |
| `apps/control-plane/src/lib/modules/invite/invite.service.ts` | Token generation, validation, acceptance flow |
| `apps/control-plane/src/pages/api/invites/index.ts` | POST create, GET list |
| `apps/control-plane/src/pages/api/invites/[token].ts` | GET validate token |
| `apps/control-plane/src/pages/api/invites/[token]/accept.ts` | POST accept invite |
| `apps/control-plane/src/pages/api/invites/[inviteId].ts` | DELETE revoke |

## System Use Cases

- **SYS-7:** Invite & Onboard User
- **UC-1.1:** Onboard Organization and Invite Team
