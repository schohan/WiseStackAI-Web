# Instructions from phase-1-foundation
_Exported on 2/18/2026 at 16:52:45 EST from Cursor (2.4.27)_

---

**User**

execute these instructions:
---
 @phase-1-foundation.md (146-201) 

---

**Cursor**

I'll implement Task 1.3 — Bootstrap Superadmin Account. Let me start by reading the context files and understanding the existing codebase.

Now let me read the existing seed files and seed runner to understand the patterns.

Now let me check how Better Auth stores users to ensure compatibility.

Now let me check how Better Auth hashes passwords and what the user document structure looks like.

Now I have a full understanding of the codebase. Let me check how Better Auth's password hashing works so the seed script is compatible.

Let me check if Better Auth exports password hashing utilities.

`hashPassword` and `verifyPassword` are available from `better-auth/crypto`. Let me verify this works.

`hashPassword` is exported from `better-auth/crypto`. Now let me also check if Better Auth generates string IDs or ObjectIds for MongoDB.

Let me verify that `better-auth/crypto` can be imported in a CLI context.

`hashPassword` from `better-auth/crypto` works in Node.js. Now let me verify the hash output format.

Now I have everything I need. Let me create the seed script.

Now update the seed runner to include the superadmin seed.

Let me check for linter errors on the modified files.

No linter errors. Let me also verify the final state of both files.

Now let me check the existing test structure to see if there's a test pattern I should follow.

Implementation is complete. Here's a summary of what was built:

## Task 1.3 — Bootstrap Superadmin Account (SYS-1)

### Files created/modified

**New:** `src/lib/db/seeds/002-superadmin.ts`
- Reads `SUPERADMIN_EMAIL` (required), `SUPERADMIN_PASSWORD` (required), and `SUPERADMIN_NAME` (optional, defaults to "Superadmin") from environment variables
- Aborts with a clear error if required env vars are missing
- Checks if a user with the given email already exists — skips if so (idempotent)
- Verifies the `superadmin` role exists from seed 001-rbac
- Hashes the password using `hashPassword` from `better-auth/crypto` (scrypt, same algorithm Better Auth uses internally)
- Creates a **user document** in the `user` collection matching Better Auth's schema: `_id`, `email`, `name`, `emailVerified`, `image`, `createdAt`, `updatedAt`
- Creates a **credential account** in the `account` collection: `userId`, `providerId: "credential"`, `password` (hashed) — this is where Better Auth looks for passwords during sign-in
- Creates a **membership** in `memberships` with the `superadmin` role and `organizationId: null` (system-wide scope)
- Logs the bootstrap event to `auditLogs` with actor type `"system"`
- Never logs the password

**Modified:** `src/lib/db/run-seeds.ts`
- Added import and registration of `seed002Superadmin` in the `ALL_SEEDS` array (runs after 001-rbac via version ordering)

### Key design decisions

- **Password hashing:** Uses `hashPassword` from `better-auth/crypto` directly, which produces scrypt hashes in `salt:derivedKey` format — exactly what Better Auth's `verifyPassword` expects at login time
- **Two-document pattern:** Better Auth stores passwords in the `account` collection (not `user`), so the seed creates both documents for full login compatibility
- **Collection names:** Uses Better Auth's default singular names (`user`, `account`). A comment notes that if the auth config later sets `usePlural: true`, these should be updated to `users`/`accounts`

### How to run

```bash
SUPERADMIN_EMAIL=admin@example.com SUPERADMIN_PASSWORD=your-secure-password pnpm db:seed
```

