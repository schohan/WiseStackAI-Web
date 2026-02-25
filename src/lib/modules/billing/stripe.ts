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
import { TIER_LIMITS } from "./billing.schema";
import { ORGANIZATIONS_COLLECTION } from "../organization/organization.schema";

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
  if (priceId === stripeConfig.priceIdTeam) return "team";
  if (priceId === stripeConfig.priceIdPlatform) return "platform";
  return undefined;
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

  const priceId = sub.items?.data?.[0]?.price?.id;
  const plan = priceId ? planFromPriceId(priceId) : undefined;
  if (!plan) return;

  const orgId = account.organizationId;
  const repo = new BillingRepository(db, orgId);

  const subObj = sub as { current_period_end?: number };
  const periodEnd = subObj.current_period_end
    ? new Date(subObj.current_period_end * 1000)
    : undefined;

  await repo.updateStripeFields({
    stripeSubscriptionId: sub.id,
    currentPeriodEndsAt: periodEnd ?? null,
    status: sub.status === "active" ? "active" : account.status,
  });

  await repo.updatePlan(plan);
  await db
    .collection(ORGANIZATIONS_COLLECTION)
    .updateOne(
      { _id: orgId },
      { $set: { plan, updatedAt: new Date() } },
    );

  // Add plan allowance credits on new subscription or renewal (first item = main plan)
  const allowance = TIER_LIMITS[plan].maxEvaluationsPerMonth;
  if (allowance > 0) {
    await repo.addCredits(allowance, "plan_allowance", {
      referenceId: sub.id,
    });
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
    status: "cancelled",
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
  // One-time payment (e.g. credit pack): check metadata for creditsAmount (handled via checkout.session.completed)
  const invoiceObj = invoice as { billing_reason?: string; subscription?: string | { id?: string }; payment_intent?: string; metadata?: Record<string, string>; lines?: { data?: Array<{ metadata?: Record<string, string> }> }; id: string };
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
