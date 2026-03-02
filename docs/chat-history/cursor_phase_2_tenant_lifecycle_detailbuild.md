# Phase 2 tenant lifecycle details
_Exported on 2/22/2026 at 00:39:59 EST from Cursor (2.4.27)_

---

**User**

@phase-2-tenant-lifecycle.md (117-196) 

---

**Cursor**

This is a non-trivial multi-file implementation task. Let me switch to plan mode first to design the approach, as per workspace rules.

Let me gather context from all the referenced files and existing patterns in the codebase.

I now have a thorough understanding of the codebase. Let me also quickly verify the `db-config.ts` and auth schema imports.

I have complete context. Let me create the plan.

---

**User**

Implement the plan as specified, it is attached for your reference. Do NOT edit the plan file itself.

To-do's from the plan have already been created. Do not create them again. Mark them as in_progress as you work, starting with the first one. Don't stop until you have completed all the to-dos.

---

**Cursor**

Let me start implementing. I'll begin with the schema file.

Let me quickly re-read the RBAC schema for exact `RoleName` type and the organization service for the exact `createOwnerInvite` method I'll need to refactor later.

Now let me create the schema file.

Now the repository.

Now the service — the most complex file with all the business logic.

Now the API routes. Let me create the directories and all three route files.

Now the public token route — GET (no auth) and POST (auth required for accept).

Now let me refactor the `createOwnerInvite` method in `organization.service.ts` to use `InviteRepository` for consistent document shape.

Now I'll refactor the `createOwnerInvite` method to use `InviteRepository` for consistent document shape. I need to:
1. Add the `InviteRepository` import
2. Remove the unused `randomBytes` import
3. Replace the direct collection insert with repository usage

Now let me check lints and run the build to verify everything compiles.

No lint errors. Let me run the build to verify type-checking passes.

Build passes cleanly with zero errors. Let me also verify the final state of the refactored org service.

All tasks complete. Here's a summary of what was implemented:

**7 files created/modified:**

| File | Purpose |
|---|---|
| `src/lib/modules/invites/invite.schema.ts` | `InviteDocument`, `CreateInviteInput`, role-scope constants, 7 typed error classes |
| `src/lib/modules/invites/invite.repository.ts` | `InviteRepository` with `findByToken`, `findByOrg`, `findPendingByEmail`, `create` (32-byte hex token, 7-day expiry), `accept`, `delete` |
| `src/lib/modules/invites/invite.service.ts` | `InviteService` with role-scope validation, duplicate member check, seat limit enforcement (members + pending invites vs `billingAccounts.limits.maxSeats`), membership creation on accept, audit logging |
| `src/pages/api/orgs/[orgId]/invites/index.ts` | **GET** list + **POST** create (both require `member.invite` permission) |
| `src/pages/api/orgs/[orgId]/invites/[inviteId].ts` | **DELETE** revoke (requires `member.invite` permission) |
| `src/pages/api/invites/[token].ts` | **GET** public token details (no auth) + **POST** accept invite (auth required) |
| `src/lib/modules/organization/organization.service.ts` | Refactored `createOwnerInvite` to use `InviteRepository` — consistent document shape, removed dead `randomBytes` import |

**Build passes cleanly** with zero lint or type errors.

