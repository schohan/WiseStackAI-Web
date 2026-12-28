/**
 * What the app sells: the one place for plan and pack names, prices and credits. The pricing page,
 * the billing page, simulated payments, checkout and `pnpm stripe:sync` all read it.
 *
 * Changing a price: edit it here, then run `pnpm stripe:sync` (docs/runbooks/09-billing-and-credits.md).
 * Imported by browser code, so keep it free of server imports.
 */

/** Shared by everything sold through Stripe. */
interface CatalogEntry {
  /** Name on Stripe's payment page, invoices and receipts. */
  productName: string;
  priceUsd: number;
  credits: number;
  /** Finds the current price in Stripe. The same in the sandbox and in production. */
  lookupKey: string;
}

export interface PaidPlan extends CatalogEntry {
  plan: "starter" | "growth";
}

export interface CreditPack extends CatalogEntry {
  id: "small" | "medium" | "large";
}

/** Billed monthly. The credits arrive each time a month is paid. */
export const PAID_PLAN_CATALOG: Record<PaidPlan["plan"], PaidPlan> = {
  starter: {
    plan: "starter",
    productName: "WiseStackAI Starter",
    priceUsd: 99,
    credits: 10_000,
    lookupKey: "plan_starter_monthly",
  },
  growth: {
    plan: "growth",
    productName: "WiseStackAI Growth",
    priceUsd: 499,
    credits: 50_000,
    lookupKey: "plan_growth_monthly",
  },
};

/** Bought once. 1 credit costs 1¢ in every pack. */
export const CREDIT_PACKS: CreditPack[] = [
  { id: "small", productName: "2,500 WiseStackAI credits", priceUsd: 25, credits: 2_500, lookupKey: "credits_small" },
  { id: "medium", productName: "10,000 WiseStackAI credits", priceUsd: 100, credits: 10_000, lookupKey: "credits_medium" },
  { id: "large", productName: "50,000 WiseStackAI credits", priceUsd: 500, credits: 50_000, lookupKey: "credits_large" },
];

export function getCreditPack(id: string): CreditPack | undefined {
  return CREDIT_PACKS.find((pack) => pack.id === id);
}

export function creditPackLabel(pack: CreditPack): string {
  return `${pack.credits.toLocaleString("en-US")} credits ($${pack.priceUsd.toLocaleString("en-US")})`;
}

export function getPaidPlan(plan: string): PaidPlan | undefined {
  return Object.values(PAID_PLAN_CATALOG).find((entry) => entry.plan === plan);
}

/**
 * The Stripe product id, the same in the sandbox and in production. It never changes, so a
 * subscriber on an old price is still recognized after the price goes up.
 */
export function stripeProductId(entry: CatalogEntry): string {
  return `wisestackai_${entry.lookupKey}`;
}

export function planForStripeProduct(productId: string): PaidPlan["plan"] | undefined {
  return Object.values(PAID_PLAN_CATALOG).find((entry) => stripeProductId(entry) === productId)?.plan;
}
