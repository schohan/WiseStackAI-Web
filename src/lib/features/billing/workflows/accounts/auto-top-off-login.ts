import { type Db, ObjectId } from "mongodb";
import {
  MEMBERSHIPS_COLLECTION,
  MEMBERSHIP_STATUS,
  type MembershipDocument,
} from "../../../../modules/membership/membership.schema";
import { logger } from "../../../../shared/logger";
import { BillingRepository } from "./billing.repository";
import { BILLING_ACCOUNTS_COLLECTION, type BillingAccountDocument } from "./billing.schema";

/**
 * Someone signed in: start a top-off for each of their organizations that has auto top-off on and is
 * low. Any number of people can sign in at once; `topOffIfLow` buys one pack. Never throws, so billing
 * can't keep anyone out.
 */
export async function topOffAtLogin(db: Db, userId: string): Promise<void> {
  try {
    if (!ObjectId.isValid(userId)) return;
    const orgIds = await db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .distinct("organizationId", {
        userId: new ObjectId(userId),
        $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }],
      });
    if (orgIds.length === 0) return;
    const accounts = await db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .find(
        { organizationId: { $in: orgIds }, "autoTopOff.enabled": true },
        { projection: { organizationId: 1 } },
      )
      .toArray();
    for (const { organizationId } of accounts) {
      await new BillingRepository(db, organizationId).topOffIfLow();
    }
  } catch (err) {
    logger.error({ err, userId }, "credits not checked at sign-in");
  }
}
