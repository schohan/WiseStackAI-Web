/**
 * Asks Stripe about payments its webhook hasn't reported, so a buyer gets what they paid for even when
 * the webhook is late, refused or pointed somewhere else. It does the same work as the webhook, and
 * both add credits once per payment, so it doesn't matter which comes first.
 */
import { type Db, ObjectId } from "mongodb";
import { logger } from "../../../../shared/logger";
import { BillingRepository } from "./billing.repository";
import {
  BILLING_COMMERCE_EVENTS_COLLECTION,
  type BillingCommerceEventDocument,
} from "./commerce-event.schema";
import { getStripe } from "./stripe-client";
import { STRIPE_EVENTS_COLLECTION } from "./stripe-event.repository";
import { applyReversals } from "./stripe-reversals";
import { applyCheckout, applyPaidInvoice } from "./stripe-webhooks";

/** Stripe's webhook usually takes a few seconds, so younger purchases are left to it. */
const WEBHOOK_GRACE_MS = 60_000;
/** Stripe closes an unpaid checkout after a day. */
const LOOK_BACK_MS = 3 * 24 * 60 * 60_000;
const MAX_CHECKS = 5;

/**
 * Settles one waiting purchase (`key`), or all recent ones the webhook should have reported by now, and
 * a card being saved for auto top-off. Returns how many were settled.
 */
export async function confirmWithStripe(db: Db, orgId: ObjectId, key?: string): Promise<number> {
  const now = Date.now();
  const waiting = await db
    .collection<BillingCommerceEventDocument>(BILLING_COMMERCE_EVENTS_COLLECTION)
    .find({
      organizationId: orgId,
      source: "stripe",
      paymentStatus: "pending",
      // The worker that makes an automatic charge settles it.
      automatic: { $ne: true },
      ...(key
        ? { idempotencyKey: key }
        : { createdAt: { $gte: new Date(now - LOOK_BACK_MS), $lte: new Date(now - WEBHOOK_GRACE_MS) } }),
    })
    .sort({ createdAt: -1 })
    .limit(MAX_CHECKS)
    .toArray();

  const checks = waiting.map(({ referenceId, createdAt }) => ({ reference: referenceId, since: createdAt }));
  if (!key) {
    const cardSession = (await new BillingRepository(db, orgId).findByOrg())?.autoTopOff?.awaitingCard;
    if (cardSession) checks.push({ reference: cardSession, since: new Date(now) });
  }

  let settled = 0;
  for (const { reference, since } of checks) {
    if (!reference) continue;
    try {
      if (!(await settle(db, reference))) continue;
      settled += 1;
      await reportMissedWebhook(db, orgId, reference, since);
    } catch (err) {
      logger.error({ err, orgId: orgId.toString(), stripeId: reference }, "Could not confirm a purchase with Stripe");
    }
  }
  return settled;
}

/** Applies a finished checkout, or a paid upgrade. False when there is nothing to apply yet. */
async function settle(db: Db, reference: string): Promise<boolean> {
  if (reference.startsWith("cs_")) {
    const session = await getStripe().checkout.sessions.retrieve(reference);
    if (!(await applyCheckout(db, session))) return false;
    // It may have been refunded before the app heard it was paid.
    const payment = session.payment_intent;
    if (payment) await applyReversals(db, typeof payment === "string" ? payment : payment.id);
    return true;
  }
  if (reference.startsWith("sub_")) {
    const { latest_invoice: invoice } = await getStripe().subscriptions.retrieve(reference);
    const invoiceId = typeof invoice === "string" ? invoice : invoice?.id;
    return invoiceId ? applyPaidInvoice(db, invoiceId) : false;
  }
  return false;
}

async function reportMissedWebhook(db: Db, orgId: ObjectId, reference: string, since: Date): Promise<void> {
  const webhooksSince = await db
    .collection(STRIPE_EVENTS_COLLECTION)
    .countDocuments({ receivedAt: { $gte: since } }, { limit: 100 });
  logger.warn(
    { orgId: orgId.toString(), stripeId: reference, webhooksSince },
    webhooksSince === 0
      ? "Payment confirmed by asking Stripe, because no Stripe webhook has arrived since it began. Renewals need webhooks: check that `stripe listen` is running for this Stripe account, or that the webhook address is right"
      : "Payment confirmed by asking Stripe, because the webhook for it never came or failed. If it failed, stripeEvents has the error",
  );
}
