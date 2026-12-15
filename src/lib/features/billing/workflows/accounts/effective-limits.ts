import type { Db, ObjectId } from "mongodb";
import { ORGANIZATIONS_COLLECTION } from "../../../../modules/organization/organization.schema";
import {
  BILLING_ACCOUNTS_COLLECTION,
  resolveEffectiveLimits,
  type BillingLimits,
  type StoredBillingLimits,
} from "./billing.schema";

/**
 * An organisation's limits: its plan's defaults, with any per-account overrides an admin set on
 * the billing account. The one place team, project and other caps are read from.
 */
export async function effectiveLimitsForOrg(db: Db, orgId: ObjectId): Promise<BillingLimits> {
  const [org, account] = await Promise.all([
    db.collection<{ plan?: string }>(ORGANIZATIONS_COLLECTION).findOne({ _id: orgId }, { projection: { plan: 1 } }),
    db
      .collection<{ limits?: StoredBillingLimits }>(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId }, { projection: { limits: 1 } }),
  ]);
  return resolveEffectiveLimits(org?.plan ?? "free", account?.limits);
}

/** True when `count` items already use up a limit; -1 means unlimited. */
export function limitReached(limit: number, count: number): boolean {
  return limit !== -1 && count >= limit;
}
