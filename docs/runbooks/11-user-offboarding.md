# Runbook: User offboarding (deactivate, remove, delete account)

## What and when

There are three levels, from lightest to strongest:

| Action | Who | Effect | Reversible |
| --- | --- | --- | --- |
| Deactivate a member | Org admin (`member.manage`) | Loses access to this org; membership kept | Yes, reactivate |
| Remove a member | Org admin (`member.remove`) | Membership soft-deleted; sessions revoked | Yes, restore |
| Delete own account | The user | Account marked deleted everywhere; sessions revoked | Not in the app |

## Code path

1. UI: `src/pages/app/members.astro`.
2. Deactivate: `src/pages/api/orgs/[orgId]/members/[memberId]/deactivate.ts` → `MembershipService.deactivateMember` in `src/lib/modules/membership/membership.service.ts`. Reactivate: `src/pages/api/orgs/[orgId]/members/[memberId]/reactivate.ts`.
3. Remove: DELETE on `src/pages/api/orgs/[orgId]/members/[memberId].ts` → `removeUserFromOrg` (every membership the user has in the org), then all of the user's sessions are deleted. Restore: `src/pages/api/orgs/[orgId]/members/[memberId]/restore.ts` (needs `member.manage`).
4. Each of these refuses to remove the last org admin (`LastOrgAdminError`).
5. Projects: when someone has no active membership left in the org, `reassignProjectsOfDepartedMember` in `src/lib/modules/projects/project-owner.ts` moves their projects to another owner.
6. Schedules: watches and repeat benchmarks the person set up belong to the org and keep running, and keep using credits. Turn off the ones nobody needs on the project's **Watches** tab and in the **Schedule** panel on a benchmark's page. `db.benchmarks.find({organizationId: O, "schedule.setBy": U}, {name: 1, projectId: 1})` lists their benchmarks.
7. Delete account: `src/pages/api/account/delete.ts` sets `users.deletedAt` and deletes all sessions. `requireAuth` in `src/lib/middleware/auth.ts` then refuses that user. Nothing is hard-deleted; data stays for audit.

## Data

| Collection | Change |
| --- | --- |
| `memberships` | `status`: `active` → `deactivated` or `deleted`; `deletedAt` |
| `sessions` | Deleted on remove and on account deletion |
| `projects` | Owner reassigned when the person has no active membership left |
| `users` | `deletedAt` (account deletion only) |
| `auditLogs` | `member.deactivate`, `member.reactivate`, `member.remove_user`, `member.restore`, `user.delete` |

## Settings

None.

## Test it

- Unit: `npx vitest run src/test/modules/projects/project-owner.test.ts src/test/modules/auth`.
- E2E: `pnpm test:e2e org-admin.spec.ts`.
- Manual: invite a test user (see 04), deactivate them, and check that their next request gets a 403; reactivate. Then remove and restore.

## Debug it

- `db.memberships.find({userId: U})` shows the status per org and team.
- `db.users.findOne({_id: U}, {email:1, deletedAt:1})`.
- `db.projects.find({ownerId: U, organizationId: O})` should be empty after a full removal.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Cannot remove the last org_admin from the organization" | Safety check | Promote someone else first |
| Removed user can still sign in | Removal is per org; their account still exists | Expected; they land on the no-access page. Delete the account if required |
| A removed user is invited back | They keep their account | The invite link takes them to sign-in; the no-access page also lists the invite with Join. Accepting brings their old membership row back with the new role |
| Deleted user wants back in | They deleted their account | They sign in again and choose restore (`src/pages/api/account/restore.ts` clears `deletedAt`, audit `user.restore`). There is no admin action to restore someone else |
| A sole owner deletes their account | Their org keeps running with no active admin | A superadmin assigns a new org admin (gap: not prevented) |

## Undo

Reactivate or restore in Members. A deleted user can restore their own account by signing in again (see the table above).
