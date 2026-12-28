/**
 * Money that goes back to a customer: refunds and disputed payments.
 *
 * Whoever starts it, here or in the Stripe Dashboard, the app reads the payment's refunds and disputes
 * from Stripe and makes the purchase's credits match. So events can repeat, arrive late or in any
 * order, a refund that fails gives the credits back, and so does a dispute that is won.
 */
import type Stripe from "stripe";
import { type Db, ObjectId } from "mongodb";
import { bindRequestIdentity } from "../../../../request-context";
import { logger } from "../../../../shared/logger";
import { pauseAutoTopOff } from "./auto-top-off";
import { BillingRepository } from "./billing.repository";
import {
  BILLING_COMMERCE_EVENTS_COLLECTION,
  type BillingCommerceEventDocument,
  type PaymentReversal,
} from "./commerce-event.schema";
import { alertDispute } from "./dispute-alert";
import { cancelSubscriptionNow } from "./stripe";
import { getStripe } from "./stripe-client";

const MAX_TRIES = 5;

const purchases = (db: Db) => db.collection<BillingCommerceEventDocument>(BILLING_COMMERCE_EVENTS_COLLECTION);

const idOf = (ref: string | { id: string } | null | undefined) => (typeof ref === "string" ? ref : (ref?.id ?? null));

// ── Finding the purchase and its payment ───────────────────────────────

/** A pack is recorded with its payment, a plan month with its invoice. */
async function purchaseForPayment(db: Db, paymentId: string): Promise<BillingCommerceEventDocument | null> {
  const settled = { source: "stripe", paymentStatus: "paid" } as const;
  const pack = await purchases(db).findOne({ ...settled, referenceId: paymentId });
  if (pack) return pack;
  const { data } = await getStripe().invoicePayments.list({
    payment: { type: "payment_intent", payment_intent: paymentId },
    limit: 1,
  });
  const invoiceId = idOf(data[0]?.invoice);
  return invoiceId ? purchases(db).findOne({ ...settled, referenceId: invoiceId }) : null;
}

async function paymentForPurchase(purchase: BillingCommerceEventDocument): Promise<string | null> {
  const reference = purchase.referenceId ?? "";
  if (reference.startsWith("pi_")) return reference;
  if (!reference.startsWith("in_")) return null;
  const { data } = await getStripe().invoicePayments.list({ invoice: reference, status: "paid", limit: 1 });
  return idOf(data[0]?.payment.payment_intent);
}

// ── What Stripe says ───────────────────────────────────────────────────

/** Statuses where the bank has taken the money back. Early warnings (`warning_…`) haven't. */
const HELD: ReadonlySet<Stripe.Dispute.Status> = new Set(["needs_response", "under_review", "lost"]);

/** What has gone back on a payment by now, and the share of the purchase's credits that goes with it. */
async function readReversal(
  purchase: BillingCommerceEventDocument,
  paymentId: string,
): Promise<Omit<PaymentReversal, "revision">> {
  const [refunds, disputes] = await Promise.all([
    getStripe().refunds.list({ payment_intent: paymentId, limit: 100 }),
    getStripe().disputes.list({ payment_intent: paymentId, limit: 100 }),
  ]);
  const paid = purchase.amountCents ?? 0;
  const sum = (rows: Array<{ amount: number }>) => rows.reduce((total, { amount }) => total + amount, 0);
  const refundedCents = Math.min(paid, sum(refunds.data.filter(({ status }) => status !== "failed" && status !== "canceled")));
  const disputedCents = Math.min(paid - refundedCents, sum(disputes.data.filter(({ status }) => HELD.has(status))));

  const share = (cents: number) => (paid > 0 ? Math.round((purchase.creditsAdded * cents) / paid) : 0);
  const refundedCredits = share(refundedCents);
  const latest = [...disputes.data].sort((a, b) => b.created - a.created)[0]?.status;
  return {
    refundedCents,
    refundedCredits,
    disputedCents,
    disputedCredits: share(refundedCents + disputedCents) - refundedCredits,
    dispute: latest === "won" || latest === "lost" ? latest : latest && HELD.has(latest) ? "open" : null,
  };
}

// ── Making the credits match ───────────────────────────────────────────

const NONE = { refundedCents: 0, refundedCredits: 0, disputedCents: 0, disputedCredits: 0, dispute: null, revision: 0 };

/** Makes the credits of the purchase behind this payment match its refunds and disputes. */
export async function applyReversals(db: Db, paymentId: string): Promise<void> {
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    // Read before asking Stripe: if another event saves first, this answer may be the older one.
    const purchase = await purchaseForPayment(db, paymentId);
    if (!purchase) {
      logger.warn({ stripePaymentId: paymentId }, "Refund or dispute on a payment the app has no purchase for; no credits changed");
      return;
    }
    const orgId = purchase.organizationId;
    bindRequestIdentity({ orgId: orgId.toString() });
    const before = purchase.reversal ?? NONE;
    const now = await readReversal(purchase, paymentId);
    if ((Object.keys(now) as Array<keyof typeof now>).every((key) => now[key] === before[key])) return;

    // Before the credits go: the lower balance would otherwise charge the customer's card again.
    const newDispute = now.dispute === "open" && before.dispute !== "open";
    if (newDispute) await pauseAutoTopOff(db, orgId, "disputed");
    else if (now.refundedCents > before.refundedCents) await pauseAutoTopOff(db, orgId, "refunded");

    const refundDelta = before.refundedCredits - now.refundedCredits;
    const disputeDelta = before.disputedCredits - now.disputedCredits;
    const repo = new BillingRepository(db, orgId);
    const saved = await db.client.withSession((session) =>
      session.withTransaction(async () => {
        const { matchedCount } = await purchases(db).updateOne(
          // `null` also matches a purchase that has no reversal yet.
          { _id: purchase._id, "reversal.revision": purchase.reversal?.revision ?? (null as never) },
          { $set: { reversal: { ...now, revision: before.revision + 1 } } },
          { session },
        );
        if (matchedCount === 0) return false;
        await repo.reversePaidCredits(refundDelta, "payment_refund", paymentId, session);
        await repo.reversePaidCredits(disputeDelta, "payment_dispute", paymentId, session);
        return true;
      }),
    );
    if (!saved) continue;

    logger.info(
      { orgId: orgId.toString(), stripePaymentId: paymentId, credits: refundDelta + disputeDelta, ...now },
      "Credits changed for a refund or dispute",
    );
    if (newDispute) await alertDispute(db, orgId, now.disputedCents, now.disputedCredits);
    return;
  }
  throw new Error(`Refunds and disputes on ${paymentId} kept changing; try again`);
}

// ── Refunding from the app ─────────────────────────────────────────────

export class RefundError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_FOUND" | "NOT_REFUNDABLE" | "INVALID_AMOUNT" | "CHANGED",
  ) {
    super(message);
    this.name = "RefundError";
  }
}

export interface RefundQuote {
  /** Send both back with the refund, so one decision can't refund twice. */
  revision: number;
  requestId: string;
  currency: string;
  /** What can still be refunded. */
  refundableCents: number;
  /** The part whose credits haven't been used. */
  suggestedCents: number;
  /** The purchase's credits that a full refund would remove. */
  credits: number;
  balance: number;
  purchasedAt: string;
  /** The plan month's subscription is running, so it can be ended with the refund. */
  canEndPlan: boolean;
  /** Auto top-off is on, and the refund will pause it. */
  pausesAutoTopOff: boolean;
}

async function refundable(db: Db, orgId: ObjectId, purchaseId: ObjectId) {
  const purchase = await purchases(db).findOne({ _id: purchaseId, organizationId: orgId });
  if (!purchase) throw new RefundError("Purchase not found", "NOT_FOUND");
  const paid = purchase.amountCents ?? 0;
  if (purchase.source !== "stripe" || purchase.paymentStatus !== "paid" || paid <= 0) {
    throw new RefundError("Nothing was paid for this through Stripe, so there is nothing to refund.", "NOT_REFUNDABLE");
  }
  const { refundedCents, refundedCredits, disputedCredits, dispute, revision } = purchase.reversal ?? NONE;
  if (dispute === "open" || dispute === "lost") {
    throw new RefundError("The customer disputed this payment with their bank, so it can't be refunded. Answer the dispute in Stripe.", "NOT_REFUNDABLE");
  }
  if (refundedCents >= paid) throw new RefundError("This purchase is already refunded.", "NOT_REFUNDABLE");
  return {
    purchase,
    revision,
    refundableCents: paid - refundedCents,
    credits: purchase.creditsAdded - refundedCredits - disputedCredits,
    account: await new BillingRepository(db, orgId).findByOrg(),
  };
}

export async function quoteRefund(db: Db, orgId: ObjectId, purchaseId: ObjectId): Promise<RefundQuote> {
  const { purchase, revision, refundableCents, credits, account } = await refundable(db, orgId, purchaseId);
  const balance = account?.creditBalance ?? 0;
  const unused = Math.min(credits, Math.max(0, balance));
  return {
    revision,
    requestId: crypto.randomUUID(),
    currency: purchase.currency ?? "usd",
    refundableCents,
    suggestedCents: credits > 0 ? Math.floor((refundableCents * unused) / credits) : refundableCents,
    credits,
    balance,
    purchasedAt: (purchase.settledAt ?? purchase.createdAt).toISOString(),
    canEndPlan: purchase.kind !== "credit_purchase" && Boolean(account?.stripeSubscriptionId),
    pausesAutoTopOff: Boolean(account?.autoTopOff?.enabled && !account.autoTopOff.paused),
  };
}

/** Refunds part or all of a purchase in Stripe and removes that share of its credits. */
export async function refundPurchase(
  db: Db,
  orgId: ObjectId,
  purchaseId: ObjectId,
  input: { amountCents: number; revision: number; requestId: string; endPlan: boolean; actorUserId: string },
): Promise<{ purchase: BillingCommerceEventDocument; endedSubscriptionId: string | null }> {
  const { purchase, revision, refundableCents, account } = await refundable(db, orgId, purchaseId);
  const { amountCents } = input;
  if (input.revision !== revision) {
    throw new RefundError("This purchase was just refunded or disputed. Close this and check it before refunding more.", "CHANGED");
  }
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > refundableCents) {
    throw new RefundError("Enter an amount up to what can still be refunded.", "INVALID_AMOUNT");
  }
  const paymentId = await paymentForPurchase(purchase);
  if (!paymentId) throw new RefundError("Stripe has no card payment for this purchase. Refund it in the Stripe Dashboard.", "NOT_REFUNDABLE");

  await getStripe().refunds.create(
    {
      payment_intent: paymentId,
      amount: amountCents,
      reason: "requested_by_customer",
      metadata: { organizationId: orgId.toString(), actorUserId: input.actorUserId },
    },
    // A second click asks Stripe for the same refund, not another. Opening the dialog again may retry.
    { idempotencyKey: `refund:${purchaseId.toString()}:${input.requestId}:${amountCents}` },
  );
  // Stripe reports it by webhook too; doing it now shows the result at once.
  await applyReversals(db, paymentId);

  const subscriptionId = purchase.kind !== "credit_purchase" && input.endPlan ? (account?.stripeSubscriptionId ?? null) : null;
  if (subscriptionId) await cancelSubscriptionNow(subscriptionId);
  return { purchase, endedSubscriptionId: subscriptionId };
}
