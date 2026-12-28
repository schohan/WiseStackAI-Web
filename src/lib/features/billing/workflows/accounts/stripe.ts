/**
 * Stripe integration: customer, checkout, portal, and webhook handling.
 * Task 4.3 — Payment Provider Integration (Stripe).
 */

import type Stripe from "stripe";
import { type Db, ObjectId } from "mongodb";
import { stripe as stripeConfig } from "../../../../config";
import { BillingRepository } from "./billing.repository";
import { getPaidPlan, planForStripeProduct } from "./catalog";
import { getPortalConfigurationId } from "./stripe-catalog";
import { getStripe, isStripeConfigured } from "./stripe-client";
import { BillingAccountNotFoundError } from "./billing.schema";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import { TIER_LIMITS, type BillingLimits } from "./billing.schema";
import { normalizeOrganizationPlan } from "../../../../modules/organization/organization.schema";
import {
  getPlanDisplayName,
  PLAN_TIER_CONFIG,
  CUSTOMER_PLANS,
} from "./plan-config";

// ── Plan order (for upgrade comparison) ─────────────────────────────────

const PLAN_ORDER: Record<OrganizationPlan, number> = {
  free: 0,
  starter: 1,
  growth: 2,
  business: 2,
  enterprise: 3,
};

/** Compare plans for upgrade: returns true if newPlan is strictly higher than currentPlan. */
export function isUpgrade(
  currentPlanInput: OrganizationPlan | string,
  newPlanInput: OrganizationPlan | string,
): boolean {
  const currentPlan = normalizeOrganizationPlan(String(currentPlanInput));
  const newPlan = normalizeOrganizationPlan(String(newPlanInput));
  return PLAN_ORDER[newPlan] > PLAN_ORDER[currentPlan];
}

// ── Available plans (for plan selection UI) ─────────────────────────────

export interface AvailablePlan {
  plan: OrganizationPlan;
  name: string;
  limits: BillingLimits;
  /** Whether it can be bought here, by card. */
  selfServe: boolean;
  /** When true, upgrade requires contact sales. */
  contactSales: boolean;
}

/**
 * Returns plans available for display and upgrade. Free is always first; enterprise is
 * contact-sales only.
 */
export function getAvailablePlans(): AvailablePlan[] {
  return CUSTOMER_PLANS.map((plan) => ({
    plan,
    name: getPlanDisplayName(plan),
    limits: TIER_LIMITS[plan],
    selfServe: isStripeConfigured() && getPaidPlan(plan) !== undefined,
    contactSales: PLAN_TIER_CONFIG[plan].contactSales,
  }));
}

// ── Customer ───────────────────────────────────────────────────────────

export interface GetOrCreateCustomerInput {
  orgId: ObjectId;
  db: Db;
  email?: string;
  name?: string;
}

/**
 * Gets or creates a Stripe customer for the organization.
 * If the billing account already has stripeCustomerId, returns it; otherwise
 * creates a Stripe customer, updates the billing account, and returns the new id.
 */
export async function getOrCreateStripeCustomer(
  input: GetOrCreateCustomerInput,
): Promise<string> {
  const { orgId, db, email, name } = input;
  const repo = new BillingRepository(db, orgId);
  const account = await repo.findByOrg();
  if (!account) {
    throw new BillingAccountNotFoundError(orgId.toString());
  }
  if (account.stripeCustomerId) {
    return account.stripeCustomerId;
  }

  const client = getStripe();
  const customer = await client.customers.create({
    email: email ?? undefined,
    name: name ?? undefined,
    metadata: { organizationId: orgId.toString() },
  });

  // Two checkouts started at once must end up on one customer, or payments on the other are lost.
  return repo.claimStripeCustomerId(customer.id);
}

// ── Checkout session ────────────────────────────────────────────────────

export interface CreateCheckoutSessionInput {
  orgId: ObjectId;
  db: Db;
  mode: "subscription" | "one_time";
  priceId: string;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
  customerName?: string;
  /** For one_time: the pack's credits, copied to metadata so the buyer gets what was on sale. */
  creditsAmount?: number;
  actorUserId?: string;
  packId?: string;
  plan?: string;
}

/**
 * Creates a Stripe Checkout session for subscription or one-time payment.
 * Caller must have resolved org and ensured billing account exists.
 */
export async function createCheckoutSession(
  input: CreateCheckoutSessionInput,
): Promise<{ sessionId: string; url: string | null; commerceEventKey: string }> {
  const client = getStripe();
  const customerId = await getOrCreateStripeCustomer({
    orgId: input.orgId,
    db: input.db,
    email: input.customerEmail,
    name: input.customerName,
  });

  const commerceEventKey = `stripe:checkout:${input.orgId.toString()}:${crypto.randomUUID()}`;
  // The page the buyer comes back to asks about this purchase until its payment is recorded.
  const successUrl = new URL(input.successUrl);
  successUrl.searchParams.set("purchase", commerceEventKey);
  const metadata: Record<string, string> = {
    organizationId: input.orgId.toString(),
    commerceEventKey,
  };
  if (input.actorUserId) metadata.actorUserId = input.actorUserId;
  if (input.packId) metadata.packId = input.packId;
  if (input.plan) metadata.plan = input.plan;
  if (input.mode === "one_time" && input.creditsAmount != null) {
    metadata.creditsAmount = String(input.creditsAmount);
  }

  const session = await client.checkout.sessions.create({
    customer: customerId,
    mode: input.mode === "one_time" ? "payment" : "subscription",
    line_items: [{ price: input.priceId, quantity: 1 }],
    success_url: successUrl.toString(),
    cancel_url: input.cancelUrl,
    metadata,
    subscription_data:
      input.mode === "subscription"
        ? { metadata }
        : undefined,
  });

  return {
    sessionId: session.id,
    url: session.url ?? null,
    commerceEventKey,
  };
}

/** Opens Stripe's page to save a card without paying. The webhook does the rest, by `purpose`. */
export async function createCardSetupSession(input: {
  db: Db;
  orgId: ObjectId;
  returnUrl: string;
  purpose: string;
  customerEmail?: string;
}): Promise<{ sessionId: string; url: string }> {
  const { db, orgId, returnUrl, purpose } = input;
  const successUrl = new URL(returnUrl);
  successUrl.searchParams.set("card", "saved");
  const session = await getStripe().checkout.sessions.create({
    mode: "setup",
    currency: "usd",
    // A card says at once whether it was charged; a bank debit takes days.
    payment_method_types: ["card"],
    customer: await getOrCreateStripeCustomer({ orgId, db, email: input.customerEmail }),
    success_url: successUrl.toString(),
    cancel_url: returnUrl,
    metadata: { purpose, organizationId: orgId.toString() },
  });
  if (!session.url) throw new Error("Stripe returned no page to save a card");
  return { sessionId: session.id, url: session.url };
}

// ── Customer portal ────────────────────────────────────────────────────

/**
 * Creates a Stripe Customer Portal session for payment method and invoice management.
 */
export async function createPortalSession(
  customerId: string,
  returnUrl: string,
): Promise<{ url: string }> {
  const client = getStripe();
  const session = await client.billingPortal.sessions.create({
    customer: customerId,
    configuration: await getPortalConfigurationId(),
    return_url: returnUrl,
  });
  return { url: session.url };
}

// ── Subscription: change plan and cancel ─────────────────────────────────

/** Why a subscription can't change plan now. */
type PlanChangeBlock = "payment_overdue" | "cancel_scheduled" | "not_active";

export type PlanUpgradeResult =
  | { status: "updated" }
  | { status: "already_on_plan" }
  /** The change waits until this invoice is paid; Stripe drops it if it never is. */
  | { status: "payment_required"; paymentUrl: string | null }
  | { status: "blocked"; reason: PlanChangeBlock };

export type PlanDowngradeResult =
  | { status: "scheduled"; effectiveAt: Date }
  | { status: "already_on_plan" }
  | { status: "blocked"; reason: PlanChangeBlock };

/** Whether it ends instead of renewing. Stripe's own portal sets a date rather than the flag. */
export function isCancelScheduled(sub: Stripe.Subscription): boolean {
  return sub.cancel_at_period_end || Boolean(sub.cancel_at);
}

function planChangeBlock(sub: Stripe.Subscription): PlanChangeBlock | null {
  if (sub.status === "past_due" || sub.status === "unpaid") return "payment_overdue";
  if (sub.status !== "active") return "not_active";
  return isCancelScheduled(sub) ? "cancel_scheduled" : null;
}

function planOfItem(item: Stripe.SubscriptionItem): OrganizationPlan | undefined {
  const { product } = item.price;
  return planForStripeProduct(typeof product === "string" ? product : product.id);
}

/**
 * Takes a subscription off its schedule, so what Stripe has now carries on. A schedule left attached
 * would undo later changes when its next phase starts.
 */
async function releaseSchedule(sub: Stripe.Subscription): Promise<void> {
  if (!sub.schedule) return;
  const id = typeof sub.schedule === "string" ? sub.schedule : sub.schedule.id;
  await getStripe().subscriptionSchedules.release(id);
}

/** One key per subscription, price and billing month, so a double click can't charge twice. */
function upgradeKey(subscriptionId: string, priceId: string, periodStart: number): string {
  return `stripe:plan:${subscriptionId}:${priceId}:${periodStart}`;
}

function hostedInvoiceUrl(sub: Stripe.Subscription): string | null {
  const invoice = sub.latest_invoice;
  return invoice && typeof invoice !== "string" ? (invoice.hosted_invoice_url ?? null) : null;
}

/**
 * Moves a subscription to a higher plan: the full new price is charged now and the billing month
 * restarts today, so the month of credits that follows is fully paid for. Nothing changes until
 * the payment succeeds. Credits are added by the `invoice.paid` webhook, not here.
 */
export async function upgradeSubscription(input: {
  subscriptionId: string;
  newPriceId: string;
  plan: OrganizationPlan;
  actorUserId: string;
}): Promise<{ result: PlanUpgradeResult; commerceEventKey: string }> {
  const { subscriptionId, newPriceId, plan, actorUserId } = input;
  const client = getStripe();
  const sub = await client.subscriptions.retrieve(subscriptionId, {
    expand: ["latest_invoice"],
  });
  const item = sub.items.data[0];
  if (!item) {
    throw new Error("Subscription has no items");
  }
  const commerceEventKey = upgradeKey(subscriptionId, newPriceId, item.current_period_start);

  if (planOfItem(item) === plan) {
    return { result: { status: "already_on_plan" }, commerceEventKey };
  }
  if (sub.pending_update) {
    return {
      result: { status: "payment_required", paymentUrl: hostedInvoiceUrl(sub) },
      commerceEventKey,
    };
  }
  const blocked = planChangeBlock(sub);
  if (blocked) return { result: { status: "blocked", reason: blocked }, commerceEventKey };

  await releaseSchedule(sub);

  // Metadata goes first and alone: Stripe refuses it in an update that waits for payment.
  await client.subscriptions.update(subscriptionId, {
    metadata: { commerceEventKey, actorUserId, plan },
  });
  const updated = await client.subscriptions.update(
    subscriptionId,
    {
      items: [{ id: item.id, price: newPriceId }],
      billing_cycle_anchor: "now",
      proration_behavior: "none",
      payment_behavior: "pending_if_incomplete",
      expand: ["latest_invoice"],
    },
    { idempotencyKey: commerceEventKey },
  );
  return {
    result: updated.pending_update
      ? { status: "payment_required", paymentUrl: hostedInvoiceUrl(updated) }
      : { status: "updated" },
    commerceEventKey,
  };
}

/**
 * Moves a subscription to a lower plan when the paid month ends. The customer keeps the current plan
 * until then, and the renewal charges the lower price and adds its credits.
 */
export async function scheduleDowngrade(input: {
  subscriptionId: string;
  newPriceId: string;
  plan: OrganizationPlan;
}): Promise<PlanDowngradeResult> {
  const client = getStripe();
  const sub = await client.subscriptions.retrieve(input.subscriptionId);
  const item = sub.items.data[0];
  if (!item) throw new Error("Subscription has no items");
  if (planOfItem(item) === input.plan) return { status: "already_on_plan" };
  const blocked = planChangeBlock(sub);
  if (blocked) return { status: "blocked", reason: blocked };

  await releaseSchedule(sub);
  const schedule = await client.subscriptionSchedules.create({ from_subscription: sub.id });
  const now = schedule.phases[0];
  await client.subscriptionSchedules.update(schedule.id, {
    end_behavior: "release",
    phases: [
      {
        items: [{ price: item.price.id, quantity: 1 }],
        start_date: now.start_date,
        end_date: item.current_period_end,
      },
      {
        items: [{ price: input.newPriceId, quantity: 1 }],
        duration: { interval: "month" },
        proration_behavior: "none",
        // These name the change that led to the current plan. Empty values remove them.
        metadata: { plan: "", commerceEventKey: "", actorUserId: "" },
      },
    ],
  });
  return { status: "scheduled", effectiveAt: new Date(item.current_period_end * 1000) };
}

/** The plan a schedule moves this subscription to later, or null when nothing is planned. */
export async function getScheduledPlan(sub: Stripe.Subscription): Promise<OrganizationPlan | null> {
  if (!sub.schedule) return null;
  const id = typeof sub.schedule === "string" ? sub.schedule : sub.schedule.id;
  const schedule = await getStripe().subscriptionSchedules.retrieve(id, {
    expand: ["phases.items.price"],
  });
  const started = sub.items.data[0]?.current_period_start ?? 0;
  const next = schedule.phases.find((phase) => phase.start_date > started);
  const price = next?.items[0]?.price;
  if (!price || typeof price === "string" || price.deleted) return null;
  return planForStripeProduct(typeof price.product === "string" ? price.product : price.product.id) ?? null;
}

/**
 * Sets the subscription to cancel at the end of the current billing period.
 * Access continues until currentPeriodEndsAt; then customer.subscription.deleted fires.
 */
export async function cancelSubscriptionAtPeriodEnd(
  subscriptionId: string,
): Promise<void> {
  const client = getStripe();
  await releaseSchedule(await client.subscriptions.retrieve(subscriptionId));
  await client.subscriptions.update(subscriptionId, {
    cancel_at_period_end: true,
  });
}

/** Ends a subscription today. Stripe refunds nothing by itself. */
export async function cancelSubscriptionNow(subscriptionId: string): Promise<void> {
  await getStripe().subscriptions.cancel(subscriptionId);
}

/** Drops a planned cancellation or move to a lower plan, so the subscription renews as it is. */
export async function reactivateSubscription(
  subscriptionId: string,
): Promise<void> {
  const client = getStripe();
  const sub = await client.subscriptions.retrieve(subscriptionId);
  await releaseSchedule(sub);
  if (!isCancelScheduled(sub)) return;
  await client.subscriptions.update(
    subscriptionId,
    sub.cancel_at_period_end
      ? { cancel_at_period_end: false }
      : { cancel_at: "", proration_behavior: "none" },
  );
}

// ── Webhook ────────────────────────────────────────────────────────────

/**
 * Verifies the webhook signature and constructs the Stripe event.
 * Use the raw request body (string) and the Stripe-Signature header.
 */
export function constructWebhookEvent(
  rawBody: string,
  signature: string | null,
): Stripe.Event {
  const secret = stripeConfig.webhookSecret;
  if (!secret) {
    throw new Error(
      "Stripe webhook secret not configured. Set STRIPE_WEBHOOK_SECRET.",
    );
  }
  if (!signature) {
    throw new Error("Missing Stripe-Signature header");
  }
  return getStripe().webhooks.constructEvent(rawBody, signature, secret);
}
