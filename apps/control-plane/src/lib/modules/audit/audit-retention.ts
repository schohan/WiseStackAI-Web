import type { Db, ObjectId } from "mongodb";
import {
  ORGANIZATIONS_COLLECTION,
  resolveAuditLogRetentionWeeks,
  type OrganizationOperationalSettings,
} from "../organization/organization.schema";
import { createAuditEntry } from "./audit.helper";
import { AUDIT_LOGS_COLLECTION } from "./audit.schema";
import { AuditLogRepository } from "./audit.repository";

/**
 * Deletes each organization's audit entries older than its retention (with the Enterprise
 * floor), skipping orgs on legal hold. Every purge leaves an `audit.purge` tombstone recording
 * how many entries went and the period they covered. Tombstones are never purged.
 */
export async function purgeExpiredAuditLogs(db: Db, now = new Date()): Promise<{ purged: number; orgs: number; held: number }> {
  const orgs = await db
    .collection<{ _id: ObjectId; plan: string; settings?: { operational?: OrganizationOperationalSettings } }>(ORGANIZATIONS_COLLECTION)
    .find({}, { projection: { plan: 1, settings: 1 } })
    .toArray();
  const logs = db.collection(AUDIT_LOGS_COLLECTION);
  const repo = new AuditLogRepository(db);
  let purged = 0;
  let touched = 0;
  let held = 0;
  for (const org of orgs) {
    if (org.settings?.operational?.auditLegalHold) {
      held += 1;
      continue;
    }
    const weeks = resolveAuditLogRetentionWeeks({ plan: org.plan ?? "free", settings: org.settings });
    const cutoff = new Date(now.getTime() - weeks * 7 * 86_400_000);
    const filter = { organizationId: org._id, timestamp: { $lt: cutoff }, action: { $ne: "audit.purge" } };
    const oldest = await logs.find(filter, { projection: { timestamp: 1 } }).sort({ timestamp: 1 }).limit(1).next();
    if (!oldest) continue;
    const { deletedCount } = await logs.deleteMany(filter);
    if (deletedCount === 0) continue;
    purged += deletedCount;
    touched += 1;
    await repo.log(
      createAuditEntry({
        organizationId: org._id,
        actor: { userId: null, type: "system" },
        action: "audit.purge",
        resourceType: "auditLog",
        resourceId: null,
        after: { deleted: deletedCount, from: oldest.timestamp, before: cutoff, retentionWeeks: weeks },
        headers: new Headers(),
      }),
    );
  }
  return { purged, orgs: touched, held };
}
