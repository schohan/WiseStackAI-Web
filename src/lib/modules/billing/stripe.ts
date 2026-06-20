/**
 * Stripe integration: customer, checkout, portal, and webhook handling.
 * Task 4.3 — Payment Provider Integration (Stripe).
 */

import Stripe from "stripe";
import { type Db, ObjectId } from "mongodb";
import { stripe as stripeConfig } from "../../config";
import { BillingRepository } from "./billing.repository";
import { BillingAccountNotFoundError } from "./billing.schema";
import type { OrganizationPlan } from "../organization/organization.schema";
import { TIER_LIMITS, type BillingLimits } from "./billing.schema";
import { ORGANIZATIONS_COLLECTION } from "../organization/organization.schema";
import { normalizeOrganizationPlan } from "../organization/organization.schema";
import {
  getMonthlyCreditAllowance,
  getPlanDisplayName,
  isDriftEnabledForPlan,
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

function planFromPriceId(priceId: string): OrganizationPlan | undefined {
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

  await repo.updateStripeFields({ stripeCustomerId: customer.id });
  return customer.id;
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
  /** For one_time: credits to add (stored in metadata for webhook). */
  creditsAmount?: number;
}

/**
 * Creates a Stripe Checkout session for subscription or one-time payment.
 * Caller must have resolved org and ensured billing account exists.
 */
export async function createCheckoutSession(
  input: CreateCheckoutSessionInput,
): Promise<{ sessionId: string; url: string | null }> {
  const client = getStripe();
  const customerId = await getOrCreateStripeCustomer({
    orgId: input.orgId,
    db: input.db,
    email: input.customerEmail,
    name: input.customerName,
  });

  const metadata: Record<string, string> = {
    organizationId: input.orgId.toString(),
  };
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
        ? { metadata: { organizationId: input.orgId.toString() } }
        : undefined,
  });

  return {
    sessionId: session.id,
    url: session.url ?? null,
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

/**
 * Updates an existing subscription to a new price (e.g. Team → Platform).
 * Stripe prorates automatically. Call this when org already has a subscription.
 */
export async function updateSubscriptionToPlan(
  subscriptionId: string,
  newPriceId: string,
): Promise<void> {
  const client = getStripe();
  const sub = await client.subscriptions.retrieve(subscriptionId, {
    expand: ["items.data.price"],
  });
  const itemId = sub.items?.data?.[0]?.id;
  if (!itemId) {
    throw new Error("Subscription has no items");
  }
  await client.subscriptionItems.update(itemId, { price: newPriceId });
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

/**
 * Handles a Stripe webhook event: updates billing tier, subscription id,
 * period end, status, and optionally adds plan allowance credits.
 */
export async function handleStripeWebhookEvent(
  event: Stripe.Event,
  db: Db,
): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      await onCheckoutSessionCompleted(db, session);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      await onSubscriptionCreatedOrUpdated(db, sub);
      break;
    }
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      await onSubscriptionDeleted(db, sub);
      break;
    }
    case "invoice.paid": {
      const invoice = event.data.object as Stripe.Invoice;
      await onInvoicePaid(db, invoice);
      break;
    }
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      await onInvoicePaymentFailed(db, invoice);
      break;
    }
    default:
      break;
  }
}

async function onCheckoutSessionCompleted(
  db: Db,
  session: Stripe.Checkout.Session,
): Promise<void> {
  // One-time payment (credit pack): add credits from metadata
  if (session.mode === "payment" && session.payment_status === "paid") {
    const orgIdStr = session.metadata?.organizationId;
    const creditsStr = session.metadata?.creditsAmount;
    if (orgIdStr && creditsStr) {
      const amount = parseInt(creditsStr, 10);
      if (!Number.isNaN(amount) && amount > 0) {
        const orgId = new ObjectId(orgIdStr);
        const repo = new BillingRepository(db, orgId);
        const ref =
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : (session.payment_intent as Stripe.PaymentIntent | null)?.id ?? session.id;
        await repo.addCredits(amount, "top_up", { referenceId: ref });
      }
    }
  }
}

async function onSubscriptionCreatedOrUpdated(
  db: Db,
  sub: Stripe.Subscription,
): Promise<void> {
  const customerId =
    typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
  if (!customerId) return;

  const account = await BillingRepository.findByStripeCustomerId(
    db,
    customerId,
  );
  if (!account) return;

  // First item is the plan (team/platform); others are add-ons
  const items = sub.items?.data ?? [];
  const planPriceId = items[0]?.price?.id;
  const plan = planPriceId ? planFromPriceId(planPriceId) : undefined;
  if (!plan) return;

  const normalizedPlan = normalizeOrganizationPlan(plan);
  const orgId = account.organizationId;
  const repo = new BillingRepository(db, orgId);

  const subObj = sub as { current_period_end?: number; cancel_at_period_end?: boolean };
  const periodEnd = subObj.current_period_end
    ? new Date(subObj.current_period_end * 1000)
    : undefined;

  await repo.updateStripeFields({
    stripeSubscriptionId: sub.id,
    currentPeriodEndsAt: periodEnd ?? null,
    cancelAtPeriodEnd: subObj.cancel_at_period_end ?? false,
    status: sub.status === "active" ? "active" : account.status,
    driftTrackingEnabled: isDriftEnabledForPlan(normalizedPlan),
    driftAddOnSubscriptionItemId: null,
    driftAddOnCancelAtPeriodEnd: false,
  });

  const planChanged = normalizeOrganizationPlan(account.plan) !== normalizedPlan;
  const isNewSubscription = !account.stripeSubscriptionId;

  await repo.updatePlan(normalizedPlan);
  await db
    .collection(ORGANIZATIONS_COLLECTION)
    .updateOne(
      { _id: orgId },
      { $set: { plan: normalizedPlan, updatedAt: new Date() } },
    );

  if (planChanged || isNewSubscription) {
    const allowance = getMonthlyCreditAllowance(normalizedPlan);
    if (allowance > 0) {
      await repo.addCredits(allowance, "monthly_allowance", {
        referenceId: sub.id,
      });
    }
  }
}

async function onSubscriptionDeleted(
  db: Db,
  sub: Stripe.Subscription,
): Promise<void> {
  const account = await BillingRepository.findByStripeSubscriptionId(db, sub.id);
  if (!account) return;

  const orgId = account.organizationId;
  const repo = new BillingRepository(db, orgId);

  await repo.updateStripeFields({
    stripeSubscriptionId: null,
    currentPeriodEndsAt: null,
    cancelAtPeriodEnd: false,
    status: "cancelled",
    driftTrackingEnabled: false,
    driftAddOnSubscriptionItemId: null,
    driftAddOnCancelAtPeriodEnd: false,
  });
  await repo.updatePlan("free");
  await db
    .collection(ORGANIZATIONS_COLLECTION)
    .updateOne(
      { _id: orgId },
      { $set: { plan: "free", updatedAt: new Date() } },
    );
}

async function onInvoicePaid(db: Db, invoice: Stripe.Invoice): Promise<void> {
  const invoiceObj = invoice as {
    billing_reason?: string;
    subscription?: string | { id?: string };
    payment_intent?: string;
    metadata?: Record<string, string>;
    lines?: { data?: Array<{ metadata?: Record<string, string> }> };
    id: string;
    customer?: string | { id?: string };
  };

  // Subscription renewal: grant monthly credits
  if (
    invoiceObj.billing_reason === "subscription_cycle" &&
    invoiceObj.subscription
  ) {
    const subscriptionId =
      typeof invoiceObj.subscription === "string"
        ? invoiceObj.subscription
        : invoiceObj.subscription?.id;
    if (subscriptionId) {
      const account = await BillingRepository.findByStripeSubscriptionId(
        db,
        subscriptionId,
      );
      if (account) {
        const plan = normalizeOrganizationPlan(account.plan);
        const allowance = getMonthlyCreditAllowance(plan);
        if (allowance > 0) {
          const repo = new BillingRepository(db, account.organizationId);
          await repo.addCredits(allowance, "monthly_allowance", {
            referenceId: invoice.id,
          });
        }
      }
    }
    return;
  }

  // One-time payment (credit pack fallback path)
  if (invoiceObj.billing_reason === "one_time") {
    const subscriptionId =
      typeof invoiceObj.subscription === "string"
        ? invoiceObj.subscription
        : invoiceObj.subscription?.id;
    const metadata = subscriptionId
      ? undefined
      : (invoiceObj.metadata ?? invoiceObj.lines?.data?.[0]?.metadata);
    const orgIdStr = metadata?.organizationId;
    const creditsStr = metadata?.creditsAmount;
    if (orgIdStr && creditsStr) {
      const amount = parseInt(creditsStr, 10);
      if (!Number.isNaN(amount) && amount > 0) {
        const orgId = new ObjectId(orgIdStr);
        const repo = new BillingRepository(db, orgId);
        await repo.addCredits(amount, "top_up", {
          referenceId: invoiceObj.payment_intent ?? invoice.id,
        });
      }
    }
  }
}

async function onInvoicePaymentFailed(
  db: Db,
  invoice: Stripe.Invoice,
): Promise<void> {
  const customerId =
    typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  if (!customerId) return;

  const account = await BillingRepository.findByStripeCustomerId(
    db,
    customerId,
  );
  if (!account) return;

  const repo = new BillingRepository(db, account.organizationId);
  await repo.updateStripeFields({ status: "past_due" });
}
