# Module: Invite — Implementation Status

## Overview

The Invite module manages token-based invitation flow for onboarding users to organizations and teams. It creates invites with cryptographically secure tokens, validates and accepts invites (creating memberships), revokes pending invites, and enforces seat limits, role scope, and duplicate-invite invariants. The implementation uses org-scoped routes for create/list/revoke and a public token-based route for validation and acceptance.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **Schema** — Full `InviteDocument` (organizationId, teamId, email, role, token, invitedBy, expiresAt, acceptedAt, acceptedBy, createdAt); `CreateInviteInput`, `InviteQueryOptions`; `InviteRole` (org-scoped: org_admin, org_member, viewer; team-scoped: team_admin, team_member); error classes (`InviteNotFoundError`, `InviteExpiredError`, `InviteAlreadyAcceptedError`, `DuplicateInviteError`, `AlreadyMemberError`, `SeatLimitError`, `InvalidRoleScopeError`)
- **Repository** — `findByToken`, `findByOrg` (paginated, pending only), `findPendingByEmail`, `findById`, `create` (32-byte hex token, 7-day expiry), `accept` (atomic findOneAndUpdate), `delete`
- **Service** — `createInvite` (role scope validation, already-member check, duplicate-invite check, seat limit check; audits `member.invite`), `acceptInvite` (token validation, membership creation, audits `member.accept`), `listInvites`, `revokeInvite` (audits `member.remove`), `getInviteByToken` (returns `InvitePublicDetails`: email, role, organizationName, expired, accepted)
- **Invariants** — Tokens via `randomBytes(32).toString("hex")`; 7-day expiry (`INVITE_EXPIRY_MS`); single-use (accept sets `acceptedAt`); duplicate invites rejected via `findPendingByEmail`; seat limits checked via `billingAccounts.limits.maxSeats`; role scope validated (org roles without teamId, team roles require teamId)
- **Audit** — `member.invite`, `member.accept`, `member.remove` logged via `createAuditEntry` + `AuditLogRepository.log`
- **Org invites API** — GET list (paginated, `member.invite`), POST create (`member.invite`), DELETE revoke (`member.invite`)
- **Token API** — GET validate (public), POST accept (authenticated)

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/orgs/[orgId]/invites` | Yes | member.invite | List pending invites (paginated, limit/offset) |
| POST | `/api/orgs/[orgId]/invites` | Yes | member.invite | Create invite (email, role, optional teamId) |
| DELETE | `/api/orgs/[orgId]/invites/[inviteId]` | Yes | member.invite | Revoke pending invite |
| GET | `/api/invites/[token]` | No | — | Validate invite token (returns email, role, organizationName, expired, accepted) |
| POST | `/api/invites/[token]` | Yes | — | Accept invite (creates membership; requires authenticated user) |

## Code Structure

| File | Purpose |
|------|---------|
| `apps/control-plane/src/lib/modules/invites/invite.schema.ts` | Interfaces: InviteDocument, CreateInviteInput, InviteQueryOptions; role constants; error classes |
| `apps/control-plane/src/lib/modules/invites/invite.repository.ts` | Data access: findByToken, findByOrg, findPendingByEmail, findById, create, accept, delete |
| `apps/control-plane/src/lib/modules/invites/invite.service.ts` | createInvite, acceptInvite, listInvites, revokeInvite, getInviteByToken; validation, seat limit, audit |
| `apps/control-plane/src/pages/api/orgs/[orgId]/invites/index.ts` | GET list invites, POST create invite |
| `apps/control-plane/src/pages/api/orgs/[orgId]/invites/[inviteId].ts` | DELETE revoke invite |
| `apps/control-plane/src/pages/api/invites/[token].ts` | GET validate token, POST accept invite |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|-------|
| **Flow 1.1: Onboard Organization and Invite First Team** | Partially supported | Invite creation and list work; acceptance requires authenticated user. No email sent; no auto-accept after registration. |
| **Flow 2.1: Invite User and Assign Role** | Partially supported | POST create with email, role, teamId; role scope validated. No email delivery; invitee must navigate to accept flow manually. |
| **Flow 3.2: Invite User to Join a Team** | Partially supported | Team invite via `teamId` in create; team_admin, team_member roles supported. |
| **Flow 3.3: Accept an Invitation to Join a Team (User)** | Partially supported | POST `/api/invites/[token]` accepts; user must be authenticated. No dedicated invite page; no redirect to registration with pre-filled email for new users. |
| **Flow 3.4: Reject an Invitation** | Not supported | No explicit reject endpoint; invite expires via TTL. Design allows "User declines → no action; invite expires via TTL." |
| **SYS-7: Invite & Onboard User** | Partially supported | Create, validate, accept implemented. Seat limit checked at create. No email sending. New-user flow: no redirect to registration with email pre-filled; no auto-accept after registration. Existing-user flow: requires login then POST accept. |

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|----------------|-----|
| POST `/api/invites` (create) | POST `/api/orgs/[orgId]/invites` | Different path structure; implementation uses org-scoped routing for tenant isolation. |
| GET `/api/invites` (list) | GET `/api/orgs/[orgId]/invites` | Same as above. |
| GET `/api/invites/:token` (validate) | GET `/api/invites/[token]` | Implemented; path matches. |
| POST `/api/invites/:token/accept` (accept) | POST `/api/invites/[token]` | Accept is POST on same route as validate; design specifies `/accept` subpath. Functionally equivalent. |
| DELETE `/api/invites/:inviteId` (revoke) | DELETE `/api/orgs/[orgId]/invites/[inviteId]` | Org-scoped path; design did not specify org context. |
| POST `/api/invites/:inviteId/resend` (resend) | — | **Not implemented.** No resend endpoint or service method. |
| Permission `member.manage` for revoke/resend | `member.invite` used for revoke | Design specifies `member.manage` for revoke and resend; implementation uses `member.invite` for revoke. |
| Email Service — sends invitation emails | No email integration | **Not implemented.** Invite creation does not trigger email. Invitee has no way to receive token link except via external channel. |
| "If invitee is a new user, redirected to registration with email pre-filled. After registration, invite is auto-accepted." | No integration | **Not implemented.** Auth module does not support invite query params on registration; no auto-accept after registration. See Auth implementation-status. |
| "If invitee is an existing user, prompted to log in, then invite is auto-accepted." | POST accept requires auth | Partially supported: user must log in and then POST accept; no "auto-accept" — user must explicitly call accept endpoint. |
| Duplicate invites to same email for same org/role rejected | `findPendingByEmail` checks org + email | Implemented; design says "same org/role" — implementation checks org + email (does not re-check role; one pending invite per email per org). |
| TTL index on `expiresAt` for auto-cleanup | `ensureIndex` on invites.expiresAt with `expireAfterSeconds: 0` | Implemented in `001-init-schema.ts`; expired invites auto-deleted by MongoDB. |

## Integration Points

| Module | Integration |
|--------|-------------|
| **Membership** | Invite acceptance creates membership via direct `insertOne` into `memberships` (bypasses MembershipService). |
| **Auth** | `requireAuth` on create, list, revoke, accept. No integration for registration with pre-filled email or auto-accept after sign-up. |
| **Billing** | `checkSeatLimit` reads `billingAccounts.limits.maxSeats`; `-1` = unlimited. Counts members + pending invites. |
| **Audit** | `createAuditEntry` + `AuditLogRepository.log` for `member.invite`, `member.accept`, `member.remove`. |
| **RBAC** | Role lookup via `roles` collection; role scope validation (ORG_SCOPED_ROLES, TEAM_SCOPED_ROLES). |
| **Organization** | `resolveTenantContext` validates orgId; `getInviteByToken` fetches org name for public details. |
| **Email Service** | Design dependency; **not integrated.** No email sending on invite creation or resend. |

## Enhancement Context

- **Resend invite** — Design specifies POST `/api/invites/:inviteId/resend`. Would require: service method to regenerate token (or keep same token) and trigger email; API route; `member.manage` permission check.
- **Email delivery** — Invite creation should trigger email with link like `{baseUrl}/invites/{token}`. Requires Email Service integration (e.g., Resend, SendGrid). Phase 3 MVP doc mentions "Invite tab: list of pending invites with resend/revoke actions."
- **Invite acceptance UI** — Dedicated page at `/invites/[token]` that: (1) GET validates token; (2) if new user, redirects to `/register?email=...&invite=...`; (3) if existing user, prompts login then auto-POSTs accept. Auth module would need to support invite param and post-registration redirect to accept.
- **Permission alignment** — Consider using `member.manage` for revoke (and resend) per design; `member.invite` for create and list.
- **Reject flow** — Design allows "User declines → no action; invite expires via TTL." Optional: explicit reject endpoint to close invite and notify inviter (Flow 3.4).
- **getInviteByToken orgId** — Service instantiates with `new ObjectId()` for orgId when used from token route (org-agnostic); `getInviteByToken` uses `findByToken` which does not filter by org. Correct for public token lookup.
