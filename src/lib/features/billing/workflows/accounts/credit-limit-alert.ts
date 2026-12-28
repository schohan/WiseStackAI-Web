/** Tells a member about their own monthly limit, and organization admins about a project's. */
import type { Db, ObjectId } from "mongodb";
import { orgMembersWithPermission } from "../../../../modules/notification/notification-recipients";
import { NotificationService } from "../../../../modules/notification/notification.service";
import { logger } from "../../../../shared/logger";
import { REQUEST_CREDITS_HASH, type CreditLimitUsage } from "./credit-limit-view";
import { creditMonth, type CreditCap } from "./credit-limits";

/** One row per notice sent, so each goes out once a month for a limit. */
export const CREDIT_LIMIT_NOTICES_COLLECTION = "creditLimitNotices";
const WARNING_SHARE = 0.8;

export const CREDIT_LIMITS_PAGE = "/app/settings/credit-limits";

/** Never throws: a notice that can't be sent must not fail the run that paid. */
export async function alertCreditLimit(
  db: Db,
  orgId: ObjectId,
  cap: CreditCap,
  usage: CreditLimitUsage,
  refused = false,
): Promise<void> {
  const reached = refused || usage.left === 0;
  if (!reached && usage.used < usage.limit * WARNING_SHARE) return;
  try {
    const month = creditMonth();
    const level = reached ? "reached" : "warning";
    // The limit is part of the key: once it is raised, the new one gets its own notices.
    const _id = [orgId, cap.scope, cap.targetId, month, usage.limit, level].join(":");
    const { upsertedCount } = await db
      .collection<{ _id: string; createdAt: Date }>(CREDIT_LIMIT_NOTICES_COLLECTION)
      .updateOne({ _id }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
    if (upsertedCount === 0) return;

    const personal = cap.scope === "person";
    const used = `${usage.used.toLocaleString("en-US")} of ${usage.limit.toLocaleString("en-US")} credits`;
    const name = usage.projectName ?? "A project";
    await new NotificationService(db, orgId).publish({
      eventType: "credits.limit",
      title: personal
        ? reached ? "Your monthly credit limit is reached" : "Your monthly credit limit is almost used up"
        : reached ? `${name} reached its monthly credit limit` : `${name} is near its monthly credit limit`,
      message: `${personal ? "You have" : "The project has"} used ${used} this month.${
        reached ? " A run that doesn't fit is stopped, scheduled ones too, until next month or a higher limit." : ""
      }`,
      href: personal ? `/app${reached ? REQUEST_CREDITS_HASH : ""}` : CREDIT_LIMITS_PAGE,
      severity: reached ? "critical" : "warning",
      data: { scope: cap.scope, targetId: cap.targetId.toString(), used: usage.used, limit: usage.limit, level, month },
      recipients: personal ? [cap.targetId] : await orgMembersWithPermission(db, orgId, "billing.manage"),
    });
  } catch (err) {
    logger.error({ err, orgId: orgId.toString() }, "credit limit notice not sent");
  }
}
