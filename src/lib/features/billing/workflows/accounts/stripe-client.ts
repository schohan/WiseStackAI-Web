import Stripe from "stripe";
import { stripe as stripeConfig } from "../../../../config";
import { stripeKeyProblem } from "./stripe-key";

let instance: Stripe | null = null;

/** Returns a Stripe client. Throws if Stripe isn't configured, or its key belongs to another environment. */
export function getStripe(): Stripe {
  const key = stripeConfig.secretKey;
  if (!key) {
    throw new Error("Stripe is not configured. Set STRIPE_SECRET_KEY in the environment.");
  }
  if (!instance) {
    const problem = stripeKeyProblem(key, stripeConfig.environment);
    if (problem) throw new Error(problem);
    instance = new Stripe(key);
  }
  return instance;
}

/** Whether Stripe is available (secret key set). */
export function isStripeConfigured(): boolean {
  return stripeConfig.isConfigured;
}

/** Whether customers can buy now. Renewals, refunds, cancellations and webhooks don't depend on it. */
export function isSellingEnabled(): boolean {
  return stripeConfig.isConfigured && stripeConfig.checkoutEnabled;
}

/** A 503 for routes that take a new payment while selling is switched off; null when it is on. */
export function sellingPausedResponse(): Response | null {
  if (isSellingEnabled()) return null;
  return new Response(
    JSON.stringify({ error: "New purchases are paused for now. Try again later.", code: "SELLING_PAUSED" }),
    { status: 503, headers: { "Content-Type": "application/json" } },
  );
}
