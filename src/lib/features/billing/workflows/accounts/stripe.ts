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
    success_url: input.successUrl,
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

// ── Subscription: upgrade (change plan) and cancel ────────────────────────

export type PlanUpgradeResult =
  | { status: "updated" }
  | { status: "already_on_plan" }
  /** The change waits until this invoice is paid; Stripe drops it if it never is. */
  | { status: "payment_required"; paymentUrl: string | null }
  | { status: "blocked"; reason: "payment_overdue" | "cancel_scheduled" | "not_active" };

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

  const { product } = item.price;
  if (planForStripeProduct(typeof product === "string" ? product : product.id) === plan) {
    return { result: { status: "already_on_plan" }, commerceEventKey };
  }
  if (sub.pending_update) {
    return {
      result: { status: "payment_required", paymentUrl: hostedInvoiceUrl(sub) },
      commerceEventKey,
    };
  }
  if (sub.status === "past_due" || sub.status === "unpaid") {
    return { result: { status: "blocked", reason: "payment_overdue" }, commerceEventKey };
  }
  if (sub.status !== "active") {
    return { result: { status: "blocked", reason: "not_active" }, commerceEventKey };
  }
  if (sub.cancel_at_period_end) {
    return { result: { status: "blocked", reason: "cancel_scheduled" }, commerceEventKey };
  }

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
 * Sets the subscription to cancel at the end of the current billing period.
 * Access continues until currentPeriodEndsAt; then customer.subscription.deleted fires.
 */
export async function cancelSubscriptionAtPeriodEnd(
  subscriptionId: string,
): Promise<void> {
  const client = getStripe();
  await client.subscriptions.update(subscriptionId, {
    cancel_at_period_end: true,
  });
}

/**
 * Clears cancel_at_period_end so the subscription renews normally.
 */
export async function reactivateSubscription(
  subscriptionId: string,
): Promise<void> {
  const client = getStripe();
  await client.subscriptions.update(subscriptionId, {
    cancel_at_period_end: false,
  });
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
