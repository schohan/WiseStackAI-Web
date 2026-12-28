import Stripe from "stripe";
import { stripe as stripeConfig } from "../../../../config";

let instance: Stripe | null = null;

/** Returns a Stripe client. Throws if Stripe is not configured. */
export function getStripe(): Stripe {
  const key = stripeConfig.secretKey;
  if (!key) {
    throw new Error("Stripe is not configured. Set STRIPE_SECRET_KEY in the environment.");
  }
  instance ??= new Stripe(key);
  return instance;
}

/** Whether Stripe is available (secret key set). */
export function isStripeConfigured(): boolean {
  return stripeConfig.isConfigured;
}
