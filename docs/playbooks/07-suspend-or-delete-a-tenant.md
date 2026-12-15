# Playbook 07: Suspend or delete a tenant

A tenant is an organization. **Suspending** cuts it off at once and keeps its data, and can be undone. **Deleting** removes its data for good and can't be undone, except by restoring a backup.

## Suspend (or reactivate)

1. Sign in as a superadmin and open Platform Ops → Tenants (`/app/admin/tenants`).
2. Open the organization and choose **Suspend**. **Activate** reverses it.

From then on:

- its members are sent to `/app/suspended`;
- its API calls, API keys and agents get 403 `ORG_SUSPENDED`;
- its scheduled drift scans stop.

Jobs already running finish and settle their credits. Superadmins keep access, to inspect it and to reactivate it. The change is in the audit log (`auditLogs`, actions on the organization). Details, tests and failure modes: [runbook 12](../runbooks/12-org-suspension-and-deletion.md).

Suspension doesn't stop billing in Stripe. For a paying customer, also cancel or pause their subscription in the Stripe Dashboard ([playbook 08](08-invoices.md)).

## Delete a tenant's data for good

The app has **no delete button** for an organization yet. Until it does, `deploy/ops tenant` runs `scripts/tenant-data.js` against an environment's database, and you remove uploads and the Stripe customer by hand. Try it on a laptop copy or staging first.

### What gets deleted where

| Data | Where | Removed by |
| --- | --- | --- |
| Projects, Quick Compares, benchmarks and results, datasets, drift, reports, billing account, ledger, audit entries, invites, API keys, webhooks, memberships, the org's settings and queued jobs | The database: every document with its `organizationId` (or `orgId`), plus `jobQueue` (`payload.organizationId`) and `systemConfig` (`scope: "org"`) | `deploy/ops tenant`, step 5 |
| Users who belong to **no other** organization: their user, sign-in accounts and sessions | `users`, `accounts`, `sessions` | `deploy/ops tenant`, step 5. Users with another membership keep their account; superadmins always do. |
| Uploads | The bucket, under `<FILE_STORAGE_S3_PREFIX><org-id>/` | You, step 6 |
| Customer, subscriptions, invoices | Stripe | You, step 7. Stripe keeps invoices for tax records |
| Copies in backups | `~/wisestack/backups/`, Atlas snapshots, off-host copies | Expire as backups rotate (14 days by default). Note the date the last copy expires |
| Log lines naming the organization | Docker logs, your log tool | Expire with log retention |

### Steps

1. **Confirm** the request in writing: which organization (name **and** id from Platform Ops → Tenants), who asked, and that they have the right to ask. If they want their data, export it first: report and spend exports (CSV) on their pages, while the organization is still active, or `mongoexport` per collection filtered by `organizationId`.
2. **Suspend** the organization (above). The script refuses an active one.
3. **Back up** the environment: `deploy/ops backup production`. This copy is your undo if the wrong organization is deleted; it expires like any other.
4. **Count what will go.** It changes nothing, and reaches the database the way the app does, wherever it is (in the stack, on the host, Atlas):

   ```bash
   deploy/ops tenant production <org-id>
   ```

   It prints `Would delete from organization <name> (<id>):` and a count per collection, and how many users keep their account. Check the name and the counts are what you expect.

5. **Delete the database records.** It asks first (`OPS_YES=1` answers yes) and refuses an organization that isn't suspended:

   ```bash
   deploy/ops tenant production <org-id> --delete
   ```

   On Cloud Run or Fargate there is no `deploy/ops`: run `ORG_ID=<org-id> [DELETE=yes] mongosh "<DATABASE_URL>" scripts/tenant-data.js` from a machine Atlas allows.

6. **Delete the uploads** (S3 or R2; for the in-stack SeaweedFS, run it in the `amazon/aws-cli` container as `deploy/vps/backup.sh` does):

   ```bash
   aws s3 rm "s3://<bucket>/<prefix><org-id>/" --recursive --dryrun     # check the list, then without --dryrun
   ```

   With bucket versioning on, also delete the old versions, or let the lifecycle rule expire them.
7. **Stripe:** cancel any subscription, then delete the customer (Customers → the customer → Delete). The `stripeCustomerId` is in their billing account; look it up before step 5.
8. **Record** what was deleted and when, and when the last backup containing it expires. Tell the requester.

Check afterwards: the organization is gone from Platform Ops → Tenants, and step 4 again fails with `No organization <id>`.

### Undo

Only by restoring the step 3 backup, which rolls back **every** tenant to that moment ([playbook 06](06-backups-and-restore.md)). To bring back one organization alone, restore into a separate database and copy its documents across.

## What's missing

A tenant deletion feature in the app: a superadmin action that requires the organization to be suspended, asks for its name to confirm, exports its data, deletes database records, uploads and the Stripe customer together, and writes an audit entry that outlives it. `deploy/ops tenant` covers only the database. Recorded in `docs/plans/todo.md`.
