/** Which Stripe account a key belongs to, and where it may be used. Read by startup checks, so it imports no settings. */
import { isProductionEnv } from "../../../../shared/node-env";

export type StripeMode = "sandbox" | "live";

/** Secret and restricted keys only. */
export function stripeKeyMode(key: string): StripeMode | null {
  if (/^(sk|rk)_test_/.test(key)) return "sandbox";
  if (/^(sk|rk)_live_/.test(key)) return "live";
  return null;
}

/**
 * Why this key can't be used here, or null when it can. A live key takes real money, so it works only
 * where ENVIRONMENT is production; there, a sandbox key would give credits away for test cards.
 */
export function stripeKeyProblem(key: string, environment: string | undefined): string | null {
  const mode = stripeKeyMode(key);
  if (!mode) return "STRIPE_SECRET_KEY must start with sk_test_, sk_live_, rk_test_ or rk_live_.";
  const production = isProductionEnv(environment);
  if (production && mode === "sandbox") {
    return "STRIPE_SECRET_KEY is a sandbox key, but ENVIRONMENT is production. Use the live key (sk_live_ or rk_live_).";
  }
  if (!production && mode === "live") {
    return "STRIPE_SECRET_KEY is a live key, which charges real cards. It works only where ENVIRONMENT is production; use a sandbox key here.";
  }
  return null;
}
