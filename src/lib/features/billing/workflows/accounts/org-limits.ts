import type { Db, ObjectId } from "mongodb";
import {
  BILLING_ACCOUNTS_COLLECTION,
  resolveEffectiveLimits,
  type BillingLimits,
  type StoredBillingLimits,
} from "./billing.schema";

/**
 * The limits that apply to an org: its plan's defaults with any per-org override stored on its
 * billing account. The one place create checks read limits from, so Settings → Billing and the
 * refusals agree. An org with no billing account gets its plan's defaults.
 */
export async function effectiveOrgLimits(db: Db, orgId: ObjectId): Promise<BillingLimits> {
  const [org, account] = await Promise.all([
    db.collection<{ _id: ObjectId; plan?: string }>("organizations").findOne({ _id: orgId }, { projection: { plan: 1 } }),
    db
      .collection<{ organizationId: ObjectId; limits?: StoredBillingLimits }>(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId }, { projection: { limits: 1 } }),
  ]);
  return resolveEffectiveLimits(org?.plan ?? "free", account?.limits ?? null);
}
