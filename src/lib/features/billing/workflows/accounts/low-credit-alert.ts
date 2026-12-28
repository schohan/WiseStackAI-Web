/** Tells billing admins that credits are running low, on the charge that took the balance past a level. */
import type { Db, ObjectId } from "mongodb";
import { orgMembersWithPermission } from "../../../../modules/notification/notification-recipients";
import { NotificationService } from "../../../../modules/notification/notification.service";
import { logger } from "../../../../shared/logger";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
  type BillingAccountDocument,
  type CreditUsageReason,
  type CreditUsageRecordDocument,
} from "./billing.schema";
import { creditLevel } from "./credit-level";
import { mockPaymentsEnabled } from "./mock-payments";
import { isSellingEnabled, isStripeConfigured } from "./stripe-client";

const DAY_MS = 24 * 60 * 60_000;
const PACE_DAYS = 7;
/** Credits that left without being used by a run. */
const NOT_USAGE: CreditUsageReason[] = ["adjustment", "payment_refund", "payment_dispute"];

type AlertLevel = "low" | "very_low";

/** The level a charge took the balance to, or null when it was already there. */
function crossedLevel(before: number, after: number, plan: string): AlertLevel | null {
  const was = creditLevel(before, plan);
  const now = creditLevel(after, plan);
  if (now === "ok" || was === now || was === "very_low") return null;
  return now === "low" ? "low" : "very_low";
}

/** Auto top-off will add credits, or will say itself why it can't. */
function topOffHandlesIt({ autoTopOff }: BillingAccountDocument): boolean {
  if (!autoTopOff?.enabled) return false;
  if (mockPaymentsEnabled()) return true;
  if (!isStripeConfigured() || !isSellingEnabled()) return false;
  if (autoTopOff.paused || !autoTopOff.consent || !autoTopOff.monthlyLimitUsd) return false;
  const now = new Date();
  const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  return autoTopOff.limitReportedFor?.getTime() !== month;
}

/** Whole days the balance lasts at last week's pace, or null when nothing was used. */
async function daysLeft(db: Db, account: BillingAccountDocument, balance: number): Promise<number | null> {
  const now = Date.now();
  const [row] = await db
    .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
    .aggregate<{ used: number }>([
      {
        $match: {
          organizationId: account.organizationId,
          createdAt: { $gte: new Date(now - PACE_DAYS * DAY_MS) },
          $or: [{ amount: { $lt: 0 }, reason: { $nin: NOT_USAGE } }, { reason: "refund" }],
        },
      },
      { $group: { _id: null, used: { $sum: { $multiply: ["$amount", -1] } } } },
    ])
    .toArray();
  if (!row || row.used <= 0) return null;
  const ageDays = account.createdAt ? (now - account.createdAt.getTime()) / DAY_MS : PACE_DAYS;
  const perDay = row.used / Math.min(PACE_DAYS, Math.max(1, ageDays));
  return Math.floor(balance / perDay);
}

function lastsFor(days: number | null): string {
  if (days === null) return "";
  if (days < 1) return " At last week's pace they run out within a day.";
  return ` At last week's pace they last about ${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"}.`;
}

/** Never throws: a notice that can't be sent must not fail the run that paid. */
export async function alertIfCreditsLow(
  db: Db,
  orgId: ObjectId,
  charge: { before: number; after: number; plan: string },
): Promise<void> {
  const level = crossedLevel(charge.before, charge.after, charge.plan);
  if (!level) return;
  try {
    const accounts = db.collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION);
    const account = await accounts.findOne({ organizationId: orgId });
    if (!account || topOffHandlesIt(account)) return;

    // Refunded runs can take the balance past the same level again.
    const field = `creditAlerts.${level}`;
    const { modifiedCount } = await accounts.updateOne(
      {
        organizationId: orgId,
        $or: [{ [field]: { $exists: false } }, { [field]: { $lt: new Date(Date.now() - DAY_MS) } }],
      },
      { $set: { [field]: new Date() } },
    );
    if (modifiedCount === 0) return;

    const days = await daysLeft(db, account, charge.after);
    const left = `${charge.after.toLocaleString("en-US")} ${charge.after === 1 ? "credit is" : "credits are"} left.`;
    await new NotificationService(db, orgId).publish({
      eventType: "credits.low",
      title: level === "low" ? "Credits are running low" : "Credits are almost used up",
      message: `${left}${lastsFor(days)} Runs stop when there aren't enough. Add credits in Settings → Billing.`,
      href: "/app/settings/billing",
      severity: level === "low" ? "warning" : "critical",
      data: { balance: charge.after, level, daysLeft: days },
      recipients: await orgMembersWithPermission(db, orgId, "billing.manage"),
    });
  } catch (err) {
    logger.error({ err, orgId: orgId.toString() }, "low credit notice not sent");
  }
}
