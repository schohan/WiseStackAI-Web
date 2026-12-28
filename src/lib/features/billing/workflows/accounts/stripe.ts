/**
 * Stripe integration: customer, checkout, portal, and webhook handling.
 * Task 4.3 — Payment Provider Integration (Stripe).
 */

import Stripe from "stripe";
import { type Db, ObjectId } from "mongodb";
import { stripe as stripeConfig } from "../../../../config";
import { BillingRepository } from "./billing.repository";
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
  /** Set when Stripe is configured and plan has a self-serve price. */
  priceId?: string;
  /** When true, upgrade requires contact sales (no priceId). */
  contactSales: boolean;
}

/**
 * Returns plans available for display and upgrade. Free is always first;
 * team and platform have priceIds when Stripe is configured; enterprise is contact-sales only.
 */
export function getAvailablePlans(): AvailablePlan[] {
  return CUSTOMER_PLANS.map((plan) => ({
    plan,
    name: getPlanDisplayName(plan),
    limits: TIER_LIMITS[plan],
    priceId: getPriceIdForPlan(plan),
    contactSales: PLAN_TIER_CONFIG[plan].contactSales,
  }));
}

// ── Client ─────────────────────────────────────────────────────────────

let stripeInstance: Stripe | null = null;

/**
 * Returns a Stripe client. Throws if Stripe is not configured.
 */
export function getStripe(): Stripe {
  const key = stripeConfig.secretKey;
  if (!key) {
    throw new Error(
      "Stripe is not configured. Set STRIPE_SECRET_KEY in the environment.",
    );
  }
  if (!stripeInstance) {
    stripeInstance = new Stripe(key);
  }
  return stripeInstance;
}

/**
 * Whether Stripe is available (secret key set).
 */
export function isStripeConfigured(): boolean {
  return stripeConfig.isConfigured;
}

// ── Price ID to plan mapping (read at runtime for testability) ───────────

export function planFromPriceId(priceId: string): OrganizationPlan | undefined {
  if (priceId === stripeConfig.priceIdStarter) return "starter";
  if (priceId === stripeConfig.priceIdGrowth) return "growth";
  if (priceId === stripeConfig.priceIdBusiness) return "business";
  return undefined;
}

/** Returns Stripe price ID for a paid plan, or undefined if not configured or not self-serve. */
export function getPriceIdForPlan(planInput: OrganizationPlan | string): string | undefined {
  const plan = normalizeOrganizationPlan(String(planInput));
  if (plan === "starter") return stripeConfig.priceIdStarter;
  if (plan === "growth") return stripeConfig.priceIdGrowth;
  if (plan === "business") return stripeConfig.priceIdBusiness;
  return undefined;
}

// ── Credit packs (Task 4.5: one-time top-up) ─────────────────────────────

export interface CreditPack {
  id: string;
  credits: number;
  priceId: string;
  label: string;
}

type CreditPackConfigKey =
  | "priceIdCredits20k"
  | "priceIdCredits120k"
  | "priceIdCredits300k";

const CREDIT_PACK_DEFS: {
  id: string;
  credits: number;
  configKey: CreditPackConfigKey;
  priceUsd: number;
}[] = [
  { id: "20k", credits: 20_000, configKey: "priceIdCredits20k", priceUsd: 100 },
  { id: "120k", credits: 120_000, configKey: "priceIdCredits120k", priceUsd: 500 },
  { id: "300k", credits: 300_000, configKey: "priceIdCredits300k", priceUsd: 1000 },
];

/**
 * Returns available credit packs (only those with a configured Stripe price).
 * Used by GET credit-packs and by checkout when packId is provided.
 */
export function getCreditPacks(): CreditPack[] {
  const packs: CreditPack[] = [];
  for (const def of CREDIT_PACK_DEFS) {
    const priceId = stripeConfig[def.configKey];
    if (typeof priceId === "string") {
      packs.push({
        id: def.id,
        credits: def.credits,
        priceId,
        label: `${def.credits.toLocaleString()} credits ($${def.priceUsd})`,
      });
    }
  }
  return packs;
}

/**
 * Returns a single credit pack by id, or undefined if not found or not configured.
 */
export function getCreditPackById(packId: string): CreditPack | undefined {
  return getCreditPacks().find((p) => p.id === packId);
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

  if (item.price.id === newPriceId) {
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

// ── Drift add-on (Task 4.6 — UC-P.4) ───────────────────────────────────

/** Returns Stripe price ID for drift tracking add-on (monthly), or undefined if not configured. */
export function getDriftAddOnPriceId(): string | undefined {
  return stripeConfig.priceIdDriftAddOnMonthly;
}

/** Whether the drift add-on can be offered (Stripe configured and price set). */
export function isDriftAddOnAvailable(): boolean {
  return Boolean(stripeConfig.priceIdDriftAddOnMonthly);
}

/**
 * Adds the drift tracking add-on as a subscription item to an existing subscription.
 * Caller must ensure org has a paid plan and active subscription.
 * Returns the new subscription item id for storing (cancel at period end).
 */
export async function addDriftAddOnToSubscription(
  subscriptionId: string,
): Promise<{ subscriptionItemId: string }> {
  const priceId = getDriftAddOnPriceId();
  if (!priceId) {
    throw new Error(
      "Drift add-on is not configured. Set STRIPE_PRICE_DRIFT_ADDON_MONTHLY.",
    );
  }
  const client = getStripe();
  const item = await client.subscriptionItems.create({
    subscription: subscriptionId,
    price: priceId,
    quantity: 1,
  });
  return { subscriptionItemId: item.id };
}

/**
 * Schedules removal of the drift add-on at period end (no refund per UC-P.4).
 * We set a flag; the actual Stripe item is deleted when the period has ended
 * (reconciliation in billing service/repo when currentPeriodEndsAt < now).
 */
export function cancelDriftAddOnAtPeriodEnd(): void {
  // No Stripe call: we only persist driftAddOnCancelAtPeriodEnd in the repo.
  // Reconciliation (e.g. on getBillingStatus or cron) will delete the item when period ended.
}

/**
 * Removes the drift add-on subscription item from Stripe (no proration).
 * Call when driftAddOnCancelAtPeriodEnd is true and currentPeriodEndsAt has passed.
 */
export async function deleteDriftAddOnSubscriptionItem(
  subscriptionItemId: string,
): Promise<void> {
  const client = getStripe();
  await client.subscriptionItems.del(subscriptionItemId, {
    proration_behavior: "none",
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
