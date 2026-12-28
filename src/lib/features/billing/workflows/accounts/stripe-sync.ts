/**
 * Makes a Stripe account match `catalog.ts`: products, prices, customer portal settings and the
 * webhook endpoint. `scripts/stripe-sync.ts` runs it. Running it again changes nothing that is
 * already right.
 */
import type Stripe from "stripe";
import { CREDIT_PACKS, PAID_PLAN_CATALOG, stripeProductId, type CreditPack, type PaidPlan } from "./catalog";
import { PORTAL_METADATA } from "./stripe-catalog";
import { STRIPE_WEBHOOK_EVENTS } from "./stripe-webhook-events";

export interface StripeChange {
  description: string;
  /** Returns a line to show the person, such as a new webhook secret. */
  apply: () => Promise<string | void>;
}

export type StripeMode = "sandbox" | "live";

/** Which account a secret key belongs to; null when it isn't a server key. */
export function stripeKeyMode(key: string): StripeMode | null {
  if (/^(sk|rk)_test_/.test(key)) return "sandbox";
  if (/^(sk|rk)_live_/.test(key)) return "live";
  return null;
}

/** Lists what has to change. Nothing changes until each `apply` is called, in order. */
export async function planStripeSync(client: Stripe, webhookUrl: string | null): Promise<StripeChange[]> {
  const changes: StripeChange[] = [];
  for (const plan of Object.values(PAID_PLAN_CATALOG)) {
    changes.push(...(await planEntry(client, plan, { interval: "month" })));
  }
  for (const pack of CREDIT_PACKS) {
    changes.push(...(await planEntry(client, pack, null)));
  }
  changes.push(...(await planPortal(client)));
  if (webhookUrl) changes.push(...(await planWebhook(client, webhookUrl)));
  return changes;
}

// ── Products and prices ────────────────────────────────────────────────

async function findProduct(client: Stripe, id: string): Promise<Stripe.Product | null> {
  try {
    return await client.products.retrieve(id);
  } catch (err) {
    if ((err as { code?: string }).code === "resource_missing") return null;
    throw err;
  }
}

async function planEntry(
  client: Stripe,
  entry: PaidPlan | CreditPack,
  recurring: { interval: "month" } | null,
): Promise<StripeChange[]> {
  const changes: StripeChange[] = [];
  const productId = stripeProductId(entry);
  const amount = entry.priceUsd * 100;
  const label = `${entry.productName} at $${entry.priceUsd}${recurring ? " a month" : ""}`;

  const product = await findProduct(client, productId);
  const details = {
    name: entry.productName,
    description: `${entry.credits.toLocaleString("en-US")} credits${recurring ? " every month" : ""}`,
  };
  if (!product) {
    changes.push({
      description: `Create product: ${entry.productName}`,
      apply: async () => void (await client.products.create({ id: productId, ...details })),
    });
  } else if (!product.active || product.name !== details.name || product.description !== details.description) {
    changes.push({
      description: `Update product: ${entry.productName}`,
      apply: async () => void (await client.products.update(productId, { ...details, active: true })),
    });
  }

  const { data } = await client.prices.list({ lookup_keys: [entry.lookupKey] });
  const current = data[0];
  const matches =
    current?.active &&
    current.unit_amount === amount &&
    current.currency === "usd" &&
    (typeof current.product === "string" ? current.product : current.product.id) === productId &&
    (current.recurring?.interval ?? null) === (recurring?.interval ?? null) &&
    (current.recurring?.interval_count ?? 1) === 1;
  if (matches) return changes;

  changes.push({
    description: current ? `Replace price: ${label} (current subscribers keep theirs)` : `Create price: ${label}`,
    apply: async () => {
      // Stripe prices can't be edited, so the new one takes over the lookup key.
      await client.prices.create({
        product: productId,
        currency: "usd",
        unit_amount: amount,
        ...(recurring && { recurring }),
        lookup_key: entry.lookupKey,
        transfer_lookup_key: true,
      });
      if (current?.active) await client.prices.update(current.id, { active: false });
    },
  });
  return changes;
}

// ── Customer portal ────────────────────────────────────────────────────

/** Plan changes stay in the app, because its upgrade rule isn't one the portal can follow. */
const PORTAL_FEATURES = {
  customer_update: { enabled: true, allowed_updates: ["email", "name", "address", "tax_id"] },
  invoice_history: { enabled: true },
  payment_method_update: { enabled: true },
  subscription_cancel: { enabled: true, mode: "at_period_end" },
  subscription_update: { enabled: false },
} satisfies Stripe.BillingPortal.ConfigurationUpdateParams.Features;

function portalMatches(config: Stripe.BillingPortal.Configuration): boolean {
  const { features } = config;
  return (
    [...features.customer_update.allowed_updates].sort().join() ===
      [...PORTAL_FEATURES.customer_update.allowed_updates].sort().join() &&
    features.customer_update.enabled &&
    features.invoice_history.enabled &&
    features.payment_method_update.enabled &&
    features.subscription_cancel.enabled &&
    features.subscription_cancel.mode === "at_period_end" &&
    !features.subscription_update.enabled
  );
}

async function planPortal(client: Stripe): Promise<StripeChange[]> {
  const { data } = await client.billingPortal.configurations.list({ active: true, limit: 100 });
  const current = data.find((config) => config.metadata?.app === PORTAL_METADATA.app);
  if (!current) {
    return [
      {
        description: "Create customer portal settings: card, invoices, cancel at the end of the month",
        apply: async () =>
          void (await client.billingPortal.configurations.create({
            features: PORTAL_FEATURES,
            metadata: PORTAL_METADATA,
          })),
      },
    ];
  }
  if (portalMatches(current)) return [];
  return [
    {
      description: "Update customer portal settings",
      apply: async () =>
        void (await client.billingPortal.configurations.update(current.id, { features: PORTAL_FEATURES })),
    },
  ];
}

// ── Webhook ────────────────────────────────────────────────────────────

async function planWebhook(client: Stripe, url: string): Promise<StripeChange[]> {
  const { data } = await client.webhookEndpoints.list({ limit: 100 });
  const current = data.find((endpoint) => endpoint.url === url);
  const events = [...STRIPE_WEBHOOK_EVENTS];
  if (!current) {
    return [
      {
        description: `Create webhook: ${url}`,
        apply: async () => {
          const endpoint = await client.webhookEndpoints.create({ url, enabled_events: events });
          return `Set STRIPE_WEBHOOK_SECRET=${endpoint.secret}\nYou can see it again in the Stripe Dashboard, on the webhook's page.`;
        },
      },
    ];
  }
  const same = [...current.enabled_events].sort().join() === [...events].sort().join();
  if (same && current.status === "enabled") return [];
  return [
    {
      description: `Update webhook: ${url}`,
      apply: async () =>
        void (await client.webhookEndpoints.update(current.id, { enabled_events: events, disabled: false })),
    },
  ];
}
