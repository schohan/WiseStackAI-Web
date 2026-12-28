import type { Db } from "mongodb";
import { logger } from "../../../../shared/logger";
import { BillingRepository } from "./billing.repository";
import type { CreditUsageReason } from "./billing.schema";
import { ensureCommerceEventIndexes, recordCommerceEvent } from "./commerce-event.repository";
import type { RecordCommerceEventInput } from "./commerce-event.schema";

/** Saves the credits a payment bought together with its purchase record, once per `grantKey`. True when it added them now. */
export async function recordPaidCredits(
  db: Db,
  grantKey: string,
  reason: CreditUsageReason,
  event: RecordCommerceEventInput,
): Promise<boolean> {
  await ensureCommerceEventIndexes(db);
  const repo = new BillingRepository(db, event.organizationId);
  const added = await db.client.withSession((session) =>
    session.withTransaction(async () => {
      const granted = await repo.grantOnce(
        event.creditsAdded,
        reason,
        { grantKey, referenceId: event.referenceId ?? undefined },
        session,
      );
      await recordCommerceEvent(db, event, session);
      return granted;
    }),
  );
  logger.info(
    { orgId: event.organizationId.toString(), credits: event.creditsAdded, grantKey },
    added ? "Credits added for a payment" : "Payment already had its credits; nothing added",
  );
  return added;
}
