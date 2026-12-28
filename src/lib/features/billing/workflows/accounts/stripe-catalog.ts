/** Finds in Stripe what `pnpm stripe:sync` created there from `catalog.ts`. */
import type { CreditPack, PaidPlan } from "./catalog";
import { getStripe } from "./stripe-client";

/** Marks the customer portal settings the app owns. */
export const PORTAL_METADATA = { app: "wisestackai" } as const;

/** Stripe's price is missing, or isn't what the catalog says the customer should pay. */
export class StripeCatalogError extends Error {
  constructor(message: string) {
    super(`${message} Run \`pnpm stripe:sync\`.`);
    this.name = "StripeCatalogError";
  }
}

/**
 * The Stripe price to charge for a plan or pack. Read each time rather than cached: it is one quick
 * call before a payment page, and a price change then applies at once.
 */
export async function getStripePriceId(entry: PaidPlan | CreditPack): Promise<string> {
  const { data } = await getStripe().prices.list({ lookup_keys: [entry.lookupKey], active: true });
  const price = data[0];
  if (!price) throw new StripeCatalogError(`Stripe has no price "${entry.lookupKey}".`);
  if (price.unit_amount !== entry.priceUsd * 100 || price.currency !== "usd") {
    throw new StripeCatalogError(`Stripe's price "${entry.lookupKey}" doesn't match the catalog.`);
  }
  return price.id;
}

/** The app's customer portal settings; undefined means Stripe's own default. */
export async function getPortalConfigurationId(): Promise<string | undefined> {
  const { data } = await getStripe().billingPortal.configurations.list({ active: true, limit: 100 });
  return data.find((config) => config.metadata?.app === PORTAL_METADATA.app)?.id;
}
