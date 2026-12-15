// Lists, or deletes for good, everything one organization (tenant) has in the database.
// Docs: docs/playbooks/07-suspend-or-delete-a-tenant.md.
// Run it through deploy/ops, which reaches the environment's database the way the app does:
//
//   deploy/ops tenant <env> <org-id>             count only
//   deploy/ops tenant <env> <org-id> --delete    delete (org must be suspended; asks first)
//
// Or with mongosh directly: ORG_ID=<org-id> [DELETE=yes] mongosh "<DATABASE_URL>" scripts/tenant-data.js
//
// It deletes every document whose organizationId (or orgId) is the org, its queued jobs, its
// org-level settings, the org itself, and the accounts of users who belong to no other org.
// Uploads in the bucket, Stripe records and backups are not touched: see the playbook.

if (!process.env.ORG_ID) throw new Error("Set ORG_ID to the organization's id.");
const ORG = ObjectId(process.env.ORG_ID);
const DELETE = process.env.DELETE === "yes";

const ids = [ORG, ORG.toString()];
const byOrg = { $or: [{ organizationId: { $in: ids } }, { orgId: { $in: ids } }] };
const org = db.organizations.findOne({ _id: ORG });
if (!org) throw new Error("No organization " + ORG);
if (DELETE && org.status !== "suspended") throw new Error("Suspend the organization first.");

// Users whose only membership is this organization lose their account too; anyone with another
// membership (another org, or the platform one superadmins have) keeps it and loses only this one.
const memberIds = db.memberships.distinct("userId", { organizationId: { $in: ids } });
const elsewhere = db.memberships.distinct("userId", {
  userId: { $in: memberIds },
  organizationId: { $nin: ids }, // includes the platform membership (null) that superadmins have
});
const onlyHere = memberIds.filter((id) => !elsewhere.some((other) => other.equals(id)));

const plan = [];
for (const name of db.getCollectionNames().sort()) {
  if (name.startsWith("system.")) continue;
  plan.push([name, byOrg]);
}
plan.push(["jobQueue", { "payload.organizationId": { $in: ids } }]);
plan.push(["systemConfig", { scope: "org", scopeId: ORG.toString() }]);
plan.push(["sessions", { userId: { $in: onlyHere } }]);
plan.push(["accounts", { userId: { $in: onlyHere } }]);
plan.push(["users", { _id: { $in: onlyHere } }]);
plan.push(["organizations", { _id: ORG }]);

print((DELETE ? "Deleting" : "Would delete") + " from organization " + org.name + " (" + ORG + "):");
for (const [name, filter] of plan) {
  const count = db.getCollection(name).countDocuments(filter);
  if (!count) continue;
  print("  " + name + ": " + count);
  if (DELETE) db.getCollection(name).deleteMany(filter);
}
print("Users who keep their account (members elsewhere): " + elsewhere.length);
