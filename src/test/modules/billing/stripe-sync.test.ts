/** `pnpm stripe:sync`, run against an in-memory Stripe account. */
import { stripeKeyMode } from "../../../lib/features/billing/workflows/accounts/stripe-key.js";
import { describe, it, expect, beforeEach } from "vitest";
import type Stripe from "stripe";
import {
  CREDIT_PACKS,
  PAID_PLAN_CATALOG,
  planForStripeProduct,
  stripeProductId,
} from "../../../lib/features/billing/workflows/accounts/catalog.js";
import {
  planStripeSync,
} from "../../../lib/features/billing/workflows/accounts/stripe-sync.js";

type Row = Record<string, any>;

function fakeStripe() {
  const products = new Map<string, Row>();
  const prices: Row[] = [];
  const portals: Row[] = [];
  const webhooks: Row[] = [];
  let writes = 0;
  const add = (rows: Row[], prefix: string, extra: Row = {}) => async (params: Row) => {
    writes++;
    const row = { id: `${prefix}_${rows.length + 1}`, active: true, ...extra, ...params };
    rows.push(row);
    return row;
  };
  const edit = (rows: Row[]) => async (id: string, params: Row) => {
    writes++;
    return Object.assign(rows.find((r) => r.id === id)!, params);
  };
  const client = {
    products: {
      retrieve: async (id: string) => {
        const found = products.get(id);
        if (!found) throw Object.assign(new Error("No such product"), { code: "resource_missing" });
        return found;
      },
      create: async (params: Row) => {
        writes++;
        products.set(params.id, { active: true, ...params });
      },
      update: async (id: string, params: Row) => {
        writes++;
        Object.assign(products.get(id)!, params);
      },
    },
    prices: {
      list: async ({ lookup_keys: [key] }: Row) => ({ data: prices.filter((p) => p.lookup_key === key) }),
      create: async (params: Row) => {
        for (const p of prices) if (p.lookup_key === params.lookup_key) p.lookup_key = null;
        return add(prices, "price")(params);
      },
      update: edit(prices),
    },
    billingPortal: {
      configurations: { list: async () => ({ data: portals }), create: add(portals, "bpc"), update: edit(portals) },
    },
    webhookEndpoints: {
      list: async () => ({ data: webhooks }),
      create: add(webhooks, "we", { secret: "whsec_new", status: "enabled" }),
      update: edit(webhooks),
    },
  };
  return { client: client as unknown as Stripe, products, prices, portals, webhooks, writes: () => writes };
}

const URL = "https://app.example.com/api/webhooks/stripe";
let account: ReturnType<typeof fakeStripe>;

beforeEach(() => {
  account = fakeStripe();
});

async function sync(url: string | null = URL): Promise<{ done: string[]; notes: string[] }> {
  const changes = await planStripeSync(account.client, url);
  const notes: string[] = [];
  for (const change of changes) {
    const note = await change.apply();
    if (note) notes.push(note);
  }
  return { done: changes.map((c) => c.description), notes };
}

describe("planStripeSync", () => {
  it("changes nothing until the changes are applied", async () => {
    expect(await planStripeSync(account.client, URL)).toHaveLength(12);
    expect(account.writes()).toBe(0);
  });

  it("sets up an empty account, then finds nothing left to do", async () => {
    const { notes } = await sync();
    expect(account.products.size).toBe(5);
    expect(account.prices.map((p) => [p.lookup_key, p.unit_amount, p.recurring?.interval ?? null])).toEqual([
      ["plan_starter_monthly", 9_900, "month"],
      ["plan_growth_monthly", 49_900, "month"],
      ["credits_small", 2_500, null],
      ["credits_medium", 10_000, null],
      ["credits_large", 50_000, null],
    ]);
    expect(account.portals[0].features.subscription_update.enabled).toBe(false);
    expect(notes.join()).toContain("STRIPE_WEBHOOK_SECRET=whsec_new");

    expect((await sync()).done).toEqual([]);
  });

  it("replaces a changed price, moves the lookup key and archives the old one", async () => {
    await sync();
    // As if the catalog had said $79 when it was last synced.
    const old = account.prices[0];
    old.unit_amount = 7_900;
    const { done } = await sync();
    expect(done).toEqual([
      "Replace price: WiseStackAI Starter at $99 a month (current subscribers keep theirs)",
    ]);
    expect(old).toMatchObject({ active: false, lookup_key: null });
    expect(account.prices.at(-1)).toMatchObject({ unit_amount: 9_900, lookup_key: "plan_starter_monthly" });
    expect((await sync()).done).toEqual([]);
  });

  it("puts back settings changed by hand in the Dashboard", async () => {
    await sync();
    account.portals[0].features.subscription_update.enabled = true;
    account.portals[0].features = structuredClone(account.portals[0].features);
    account.webhooks[0].enabled_events = ["invoice.paid"];
    account.products.get(stripeProductId(CREDIT_PACKS[0]))!.active = false;
    expect((await sync()).done).toEqual([
      "Update product: 2,500 WiseStackAI credits",
      "Update customer portal settings",
      `Update webhook: ${URL}`,
    ]);
  });

  it("leaves the webhook alone without an address", async () => {
    await sync(null);
    expect(account.webhooks).toHaveLength(0);
  });
});

describe("catalog", () => {
  it("sells every pack, and Starter, at about 1¢ a credit", () => {
    for (const pack of CREDIT_PACKS) expect(pack.credits).toBe(pack.priceUsd * 100);
    for (const plan of Object.values(PAID_PLAN_CATALOG)) {
      expect((plan.priceUsd * 100) / plan.credits).toBeCloseTo(1, 1);
    }
  });

  it("finds the plan from its Stripe product", () => {
    expect(planForStripeProduct("wisestackai_plan_growth_monthly")).toBe("growth");
    expect(planForStripeProduct("wisestackai_credits_small")).toBeUndefined();
  });
});

it("tells sandbox and live keys apart", () => {
  expect(stripeKeyMode("sk_test_1")).toBe("sandbox");
  expect(stripeKeyMode("rk_live_1")).toBe("live");
  expect(stripeKeyMode("pk_live_1")).toBeNull();
});
