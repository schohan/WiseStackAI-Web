/**
 * What the app does when Stripe reports a payment or a subscription change.
 *
 * Stripe can send an event twice, late, or out of order. So subscriptions and invoices are read
 * fresh from Stripe instead of trusting the copy in the event (which also keeps their fields in the
 * API version this SDK expects), and credits are tied to the payment that bought them.
 */
import type Stripe from "stripe";
import { type Db, ObjectId } from "mongodb";
import { bindRequestIdentity } from "../../../../request-context";
import { logger } from "../../../../shared/logger";
import {
  normalizeOrganizationPlan,
  ORGANIZATIONS_COLLECTION,
  type OrganizationPlan,
} from "../../../../modules/organization/organization.schema";
import { BillingRepository } from "./billing.repository";
import type { BillingAccountDocument, BillingAccountStatus } from "./billing.schema";
import { onCardSaved, onTopOffPaid } from "./auto-top-off";
import { recordCommerceEvent } from "./commerce-event.repository";
import type { RecordCommerceEventInput } from "./commerce-event.schema";
import { planForStripeProduct } from "./catalog";
import { recordPaidCredits } from "./paid-credits";
import { getMonthlyCreditAllowance } from "./plan-config";
import { getScheduledPlan, isCancelScheduled } from "./stripe";
import { getStripe } from "./stripe-client";
import { processStripeEventOnce } from "./stripe-event.repository";
import { applyReversals } from "./stripe-reversals";

/** Handles one webhook event. A repeat of an event that already succeeded does nothing. */
export async function handleStripeWebhookEvent(event: Stripe.Event, db: Db): Promise<void> {
  await processStripeEventOnce(db, event, () => applyEvent(event, db));
}

async function applyEvent(event: Stripe.Event, db: Db): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      // A plan's checkout is followed by `invoice.paid`, which gives the plan and its credits.
      if (event.data.object.mode !== "subscription") await applyCheckout(db, event.data.object);
      return;
    case "checkout.session.async_payment_failed":
      return onPackPaymentFailed(db, event.data.object);
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return syncSubscription(db, event.data.object.id);
    case "subscription_schedule.updated":
    case "subscription_schedule.released":
      return onScheduleChanged(db, event.data.object);
    case "invoice.paid":
      await applyPaidInvoice(db, event.data.object.id);
      return;
    case "payment_intent.succeeded":
      return onTopOffPaid(db, event.data.object);
    case "refund.created":
    case "refund.updated":
    case "refund.failed":
    case "charge.dispute.created":
    case "charge.dispute.closed": {
      const paymentId = idOf(event.data.object.payment_intent);
      if (paymentId) await applyReversals(db, paymentId);
      return;
    }
    case "invoice.payment_failed":
      return onInvoicePaymentFailed(db, event.data.object.id);
    default:
      return;
  }
}

// ── Helpers ────────────────────────────────────────────────────────────

function idOf(ref: string | { id: string } | null | undefined): string | null {
  return typeof ref === "string" ? ref : (ref?.id ?? null);
}

function actorFromMetadata(metadata?: Stripe.Metadata | null): ObjectId | null {
  const id = metadata?.actorUserId;
  return id && ObjectId.isValid(id) ? new ObjectId(id) : null;
}

async function accountForCustomer(
  db: Db,
  customer: string | { id: string } | null,
): Promise<BillingAccountDocument | null> {
  const customerId = idOf(customer);
  if (!customerId) return null;
  const account = await BillingRepository.findByStripeCustomerId(db, customerId);
  if (account) bindRequestIdentity({ orgId: account.organizationId.toString() });
  else logger.warn({ stripeCustomerId: customerId }, "No organization has this Stripe customer; event ignored");
  return account;
}

/**
 * Gives what a finished checkout bought: credits, a plan or a saved card. False when it isn't finished
 * or paid yet, or wasn't started by this app.
 */
export async function applyCheckout(db: Db, session: Stripe.Checkout.Session): Promise<boolean> {
  if (session.status !== "complete") return false;
  switch (session.mode) {
    case "payment":
      return onPackCheckout(db, session);
    case "subscription": {
      const invoiceId = idOf(session.invoice);
      return invoiceId ? applyPaidInvoice(db, invoiceId) : false;
    }
    case "setup":
      return onCardSaved(db, session);
  }
}

// ── Credit packs ───────────────────────────────────────────────────────

/** The purchase a pack checkout describes, or null when the session isn't one of ours. */
function packPurchase(session: Stripe.Checkout.Session): RecordCommerceEventInput | null {
  if (session.mode !== "payment") return null;
  const { organizationId, creditsAmount, packId, commerceEventKey } = session.metadata ?? {};
  const credits = Number(creditsAmount);
  if (!organizationId || !ObjectId.isValid(organizationId)) return null;
  if (!Number.isInteger(credits) || credits <= 0) return null;

  bindRequestIdentity({ orgId: organizationId });
  return {
    organizationId: new ObjectId(organizationId),
    kind: "credit_purchase",
    source: "stripe",
    paymentStatus: "paid",
    creditsAdded: credits,
    amountCents: session.amount_total,
    currency: session.currency ?? "usd",
    packId: packId ?? null,
    actorUserId: actorFromMetadata(session.metadata),
    idempotencyKey: commerceEventKey || `stripe:checkout:${session.id}`,
    referenceId: idOf(session.payment_intent) ?? session.id,
  };
}

async function onPackCheckout(db: Db, session: Stripe.Checkout.Session): Promise<boolean> {
  // Bank debits finish checkout first and pay days later; the purchase stays pending until then.
  if (session.payment_status === "unpaid") return false;
  const purchase = packPurchase(session);
  if (!purchase) {
    logger.warn({ stripeSessionId: session.id }, "Paid Stripe checkout wasn't started by this app; no credits added");
    return false;
  }
  await recordPaidCredits(db, `stripe:checkout:${session.id}`, "top_up", purchase);
  return true;
}

async function onPackPaymentFailed(db: Db, session: Stripe.Checkout.Session): Promise<void> {
  const purchase = packPurchase(session);
  if (!purchase) return;
  await recordCommerceEvent(db, { ...purchase, paymentStatus: "failed" });
}

// ── Subscription state ─────────────────────────────────────────────────

const ENDED: ReadonlySet<Stripe.Subscription.Status> = new Set(["canceled", "incomplete_expired"]);

/** Account status while the plan is on; null when the subscription doesn't give one. */
function accountStatusFor(status: Stripe.Subscription.Status): BillingAccountStatus | null {
  switch (status) {
    case "active":
      return "active";
    case "trialing":
      return "trial";
    // Stripe is still retrying the card.
    case "past_due":
      return "past_due";
    default:
      return null;
  }
}

/** A move to a lower plan was planned or dropped, here or in the Stripe Dashboard. */
async function onScheduleChanged(db: Db, schedule: Stripe.SubscriptionSchedule): Promise<void> {
  const subscriptionId = idOf(schedule.subscription) ?? schedule.released_subscription;
  if (subscriptionId) await syncSubscription(db, subscriptionId);
}

/** Makes the organization's plan match what Stripe says about this subscription now. */
export async function syncSubscription(db: Db, subscriptionId: string): Promise<void> {
  const sub = await getStripe().subscriptions.retrieve(subscriptionId);
  const account = await accountForCustomer(db, sub.customer);
  if (!account) return;

  const current = account.stripeSubscriptionId;
  if (ENDED.has(sub.status)) {
    // An older subscription ending must not take away the plan of the one that replaced it.
    if (current === sub.id) await endSubscription(db, account, sub.id);
    return;
  }
  // The first payment isn't through, so there is no plan to give yet.
  if (sub.status === "incomplete") return;

  if (current && current !== sub.id) {
    const other = await getStripe().subscriptions.retrieve(current);
    if (!ENDED.has(other.status)) {
      logger.error(
        { stripeSubscriptionId: sub.id, currentSubscriptionId: current },
        "Organization has two live Stripe subscriptions; cancel and refund one in Stripe",
      );
      return;
    }
  }

  const item = sub.items.data[0];
  const productId = idOf(item?.price.product);
  const soldPlan = productId && planForStripeProduct(productId);
  if (!item || !soldPlan) {
    reportUnknownProduct(sub.metadata, { stripeSubscriptionId: sub.id });
    return;
  }

  const planFrom = normalizeOrganizationPlan(account.plan);
  const status = accountStatusFor(sub.status);
  // Out of retries (`unpaid`) or paused: keep the link, so paying brings the plan back.
  const plan: OrganizationPlan = status ? soldPlan : "free";

  await new BillingRepository(db, account.organizationId).updateStripeFields({
    stripeSubscriptionId: sub.id,
    currentPeriodEndsAt: new Date(item.current_period_end * 1000),
    cancelAtPeriodEnd: isCancelScheduled(sub),
    scheduledPlan: await getScheduledPlan(sub),
    status: status ?? "past_due",
  });
  if (planFrom === plan) return;

  await setPlan(db, account.organizationId, plan);
  // A change asked for in the app has its own purchase record, settled when its invoice is paid.
  if (sub.metadata.plan === plan) return;
  await recordCommerceEvent(db, {
    organizationId: account.organizationId,
    kind: "plan_change",
    source: "stripe",
    paymentStatus: "not_charged",
    creditsAdded: 0,
    planFrom,
    planTo: plan,
    idempotencyKey: `stripe:sub:${sub.id}:plan:${plan}:${item.current_period_end}`,
    referenceId: sub.id,
    note: status ? "Plan changed in Stripe" : "Plan stopped: payment overdue",
  });
}

async function setPlan(db: Db, orgId: ObjectId, plan: OrganizationPlan): Promise<void> {
  await new BillingRepository(db, orgId).updatePlan(plan);
  await db
    .collection(ORGANIZATIONS_COLLECTION)
    .updateOne({ _id: orgId }, { $set: { plan, updatedAt: new Date() } });
}

async function endSubscription(
  db: Db,
  account: BillingAccountDocument,
  subscriptionId: string,
): Promise<void> {
  // Recorded first: once the link is cleared, a retry would no longer reach this.
  await recordCommerceEvent(db, {
    organizationId: account.organizationId,
    kind: "plan_change",
    source: "stripe",
    paymentStatus: "not_charged",
    creditsAdded: 0,
    planFrom: normalizeOrganizationPlan(account.plan),
    planTo: "free",
    idempotencyKey: `stripe:sub-deleted:${subscriptionId}`,
    referenceId: subscriptionId,
    note: "Subscription cancelled",
  });
  await setPlan(db, account.organizationId, "free");
  await new BillingRepository(db, account.organizationId).updateStripeFields({
    stripeSubscriptionId: null,
    currentPeriodEndsAt: null,
    cancelAtPeriodEnd: false,
    scheduledPlan: null,
    status: "cancelled",
  });
}

/**
 * A product the app doesn't sell. On a subscription started in the app it means a customer paid for
 * something the catalog no longer has, so fail and let Stripe retry until that's fixed.
 * One made by hand in the Stripe Dashboard is left to whoever made it.
 */
function reportUnknownProduct(metadata: Stripe.Metadata | null, ids: Record<string, string>): void {
  if (metadata?.organizationId) {
    throw new Error(`No plan matches the Stripe product on ${Object.values(ids).join(", ")}`);
  }
  logger.warn(ids, "Stripe subscription is for something the app doesn't sell; left alone");
}

// ── Subscription invoices ──────────────────────────────────────────────

/** Products charged for a full month. Part-month adjustments made in the Dashboard don't count. */
function fullMonthProducts(invoice: Stripe.Invoice): string[] {
  return invoice.lines.data
    .filter((line) => line.amount > 0 && !line.parent?.subscription_item_details?.proration)
    .flatMap((line) => idOf(line.pricing?.price_details?.product) ?? []);
}

/** The first month, a renewal or an upgrade was paid: give that month's credits. */
export async function applyPaidInvoice(db: Db, invoiceId: string): Promise<boolean> {
  const invoice = await getStripe().invoices.retrieve(invoiceId);
  const details = invoice.parent?.subscription_details;
  const subscriptionId = idOf(details?.subscription);
  if (!details || !subscriptionId || invoice.status !== "paid") return false;

  const account = await accountForCustomer(db, invoice.customer);
  if (!account) {
    reportUnknownCustomer(details.metadata, invoiceId);
    return false;
  }

  const products = fullMonthProducts(invoice);
  const plan = products.map(planForStripeProduct).find((sold) => sold !== undefined);
  const credits = plan ? getMonthlyCreditAllowance(plan) : 0;
  if (plan && credits > 0) {
    const renewal = invoice.billing_reason === "subscription_cycle";
    // The key stays on the subscription after the change it was made for, so renewals ignore it.
    const requested = !renewal && details.metadata?.plan === plan;
    await recordPaidCredits(db, `stripe:invoice:${invoiceId}`, "monthly_allowance", {
      organizationId: account.organizationId,
      kind: renewal ? "subscription_renewal" : "plan_change",
      source: "stripe",
      paymentStatus: "paid",
      creditsAdded: credits,
      amountCents: invoice.amount_paid,
      currency: invoice.currency,
      planFrom: renewal ? plan : normalizeOrganizationPlan(account.plan),
      planTo: plan,
      actorUserId: requested ? actorFromMetadata(details.metadata) : null,
      idempotencyKey:
        (requested && details.metadata?.commerceEventKey) || `stripe:invoice:${invoiceId}`,
      referenceId: invoiceId,
      note: renewal ? "Subscription renewal" : "Plan payment",
    });
  } else if (!plan && products.length > 0) {
    reportUnknownProduct(details.metadata, { stripeInvoiceId: invoiceId });
  }

  await syncSubscription(db, subscriptionId);
  return true;
}

function reportUnknownCustomer(metadata: Stripe.Metadata | null, invoiceId: string): void {
  if (metadata?.organizationId) {
    throw new Error(`No billing account has the Stripe customer on ${invoiceId}`);
  }
}

async function onInvoicePaymentFailed(db: Db, invoiceId: string): Promise<void> {
  const invoice = await getStripe().invoices.retrieve(invoiceId);
  const account = await accountForCustomer(db, invoice.customer);
  if (!account) return;

  await recordCommerceEvent(db, {
    organizationId: account.organizationId,
    kind: "payment_failed",
    source: "stripe",
    paymentStatus: "failed",
    creditsAdded: 0,
    amountCents: invoice.amount_due,
    currency: invoice.currency,
    idempotencyKey: `stripe:invoice-failed:${invoiceId}`,
    referenceId: invoiceId,
    note: invoice.billing_reason ?? "Payment failed",
  });
  const subscriptionId = idOf(invoice.parent?.subscription_details?.subscription);
  if (subscriptionId) await syncSubscription(db, subscriptionId);
}
