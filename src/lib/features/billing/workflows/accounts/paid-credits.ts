import type { Db } from "mongodb";
import { BillingRepository } from "./billing.repository";
import type { CreditUsageReason } from "./billing.schema";
import { ensureCommerceEventIndexes, recordCommerceEvent } from "./commerce-event.repository";
import type { RecordCommerceEventInput } from "./commerce-event.schema";

/** Saves the credits a payment bought together with its purchase record, once per `grantKey`. */
export async function recordPaidCredits(
  db: Db,
  grantKey: string,
  reason: CreditUsageReason,
  event: RecordCommerceEventInput,
): Promise<void> {
  await ensureCommerceEventIndexes(db);
  const repo = new BillingRepository(db, event.organizationId);
  await db.client.withSession((session) =>
    session.withTransaction(async () => {
      await repo.grantOnce(
        event.creditsAdded,
        reason,
        { grantKey, referenceId: event.referenceId ?? undefined },
        session,
      );
      await recordCommerceEvent(db, event, session);
    }),
  );
}
