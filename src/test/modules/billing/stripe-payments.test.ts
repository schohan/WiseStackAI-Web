/**
 * Paying through Stripe: webhooks, checkout and plan upgrades. Stripe itself is replaced by an
 * in-memory stand-in whose objects have the shape of the API version the SDK is pinned to.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import type Stripe from "stripe";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
} from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { BILLING_COMMERCE_EVENTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/commerce-event.schema.js";
import { STRIPE_EVENTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/stripe-event.repository.js";
import { getOrCreateStripeCustomer } from "../../../lib/features/billing/workflows/accounts/stripe.js";
import { handleStripeWebhookEvent } from "../../../lib/features/billing/workflows/accounts/stripe-webhooks.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";
import { migration051PaymentSafety } from "../../../lib/db/migrations/051-payment-safety.js";
import { asyncLocalStorage, withRequestContext } from "../../../lib/request-context.js";

// Product ids, which is how the app recognizes a plan.
const STARTER = "wisestackai_plan_starter_monthly";
const GROWTH = "wisestackai_plan_growth_monthly";
const CUSTOMER = "cus_1";
const SUB = "sub_1";
const PERIOD_START = 1_798_700_000;
const PERIOD_END = 1_801_400_000;
const WEBHOOK_SECRET = "whsec_test";
const testUserId = "507f1f77bcf86cd799439011";

const stripeApi = vi.hoisted(() => ({
  subscriptions: new Map<string, unknown>(),
  invoices: new Map<string, unknown>(),
  schedules: new Map<string, unknown>(),
  createSchedule: vi.fn(),
  updateSchedule: vi.fn(),
  releaseSchedule: vi.fn(),
  listPrices: vi.fn(),
  updateSubscription: vi.fn(),
  createCheckout: vi.fn(),
  checkouts: new Map<string, unknown>(),
  createCustomer: vi.fn(),
}));

vi.mock("stripe", async (importOriginal) => {
  const { default: RealStripe } = await importOriginal<typeof import("stripe")>();
  const read = (from: Map<string, unknown>) => async (id: string) => {
    const found = from.get(id);
    if (!found) throw new Error(`No such object: ${id}`);
    return found;
  };
  return {
    default: class {
      subscriptions = {
        retrieve: read(stripeApi.subscriptions),
        update: stripeApi.updateSubscription,
      };
      subscriptionSchedules = {
        retrieve: read(stripeApi.schedules),
        create: stripeApi.createSchedule,
        update: stripeApi.updateSchedule,
        release: stripeApi.releaseSchedule,
      };
      invoices = { retrieve: read(stripeApi.invoices) };
      prices = { list: stripeApi.listPrices };
      checkout = { sessions: { create: stripeApi.createCheckout, retrieve: read(stripeApi.checkouts) } };
      customers = { create: stripeApi.createCustomer };
      refunds = { list: async () => ({ data: [] }) };
      disputes = { list: async () => ({ data: [] }) };
      // The real signature check; it needs no network.
      webhooks = new RealStripe("sk_test_unused").webhooks;
    },
  };
});

const STRIPE_PRICES: Record<string, number> = {
  plan_starter_monthly: 9_900,
  plan_growth_monthly: 49_900,
  credits_medium: 10_000,
};

const testDbRef = { current: null as Db | null };
vi.mock("../../../lib/db-config", () => ({ getMongoDb: () => testDbRef.current }));
vi.mock("../../../lib/middleware", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/middleware")>()),
  requireAuth: () => ({ user: { id: testUserId, email: "admin@example.com" }, session: {} }),
  resolveTenantContext: async () => orgId,
  requirePermission: async () => undefined,
}));

let db: Db;
let orgId: ObjectId;

beforeAll(async () => {
  db = await setupTestDb();
  testDbRef.current = db;
  await migration051PaymentSafety.up(db);
});
afterAll(teardownTestDb);
afterEach(() => vi.unstubAllEnvs());

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
  stripeApi.subscriptions.clear();
  stripeApi.invoices.clear();
  stripeApi.schedules.clear();
  stripeApi.checkouts.clear();
  stripeApi.createSchedule.mockReset().mockResolvedValue({ id: "sub_sched_1", phases: [{ start_date: PERIOD_START }] });
  stripeApi.updateSchedule.mockReset();
  stripeApi.releaseSchedule.mockReset();
  stripeApi.updateSubscription.mockReset();
  stripeApi.createCheckout.mockReset().mockResolvedValue({ id: "cs_new", url: "https://pay.test/cs_new" });
  stripeApi.createCustomer.mockReset();
  stripeApi.listPrices.mockReset().mockImplementation(async ({ lookup_keys: [key] }) => ({
    data: STRIPE_PRICES[key] ? [{ id: `price_${key}`, unit_amount: STRIPE_PRICES[key], currency: "usd" }] : [],
  }));
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET);
});

// ── Fixtures ───────────────────────────────────────────────────────────

async function seedOrg(account: Record<string, unknown> = {}): Promise<void> {
  const now = new Date();
  await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: orgId,
    name: "Test Org",
    slug: "test-org",
    plan: account.plan ?? "free",
    createdAt: now,
    updatedAt: now,
  });
  await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: orgId,
    plan: "free",
    limits: { maxProjects: 3 },
    usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
    creditBalance: 0,
    stripeCustomerId: CUSTOMER,
    status: "active",
    createdAt: now,
    updatedAt: now,
    ...account,
  });
}

function subscription(overrides: Partial<Stripe.Subscription> = {}, product = STARTER) {
  const sub = {
    id: SUB,
    customer: CUSTOMER,
    status: "active",
    cancel_at_period_end: false,
    metadata: {},
    pending_update: null,
    latest_invoice: null,
    items: {
      data: [
        {
          id: "si_1",
          price: { id: "price_any", product },
          current_period_start: PERIOD_START,
          current_period_end: PERIOD_END,
        },
      ],
    },
    ...overrides,
  };
  stripeApi.subscriptions.set(sub.id, sub);
  return sub;
}

function invoice(
  id: string,
  reason: Stripe.Invoice.BillingReason,
  opts: {
    product?: string;
    amount?: number;
    proration?: boolean;
    metadata?: Record<string, string>;
    overrides?: Record<string, unknown>;
  } = {},
) {
  const amount = opts.amount ?? 9900;
  const inv = {
    id,
    status: "paid",
    customer: CUSTOMER,
    billing_reason: reason,
    amount_paid: amount,
    amount_due: amount,
    currency: "usd",
    parent: {
      type: "subscription_details",
      subscription_details: { subscription: SUB, metadata: opts.metadata ?? {} },
    },
    lines: {
      data: [
        {
          amount,
          parent: { subscription_item_details: { proration: opts.proration ?? false } },
          pricing: { price_details: { price: "price_any", product: opts.product ?? STARTER } },
        },
      ],
    },
    ...opts.overrides,
  };
  stripeApi.invoices.set(id, inv);
  return inv;
}

function packSession(overrides: Record<string, unknown> = {}) {
  return {
    id: "cs_1",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    payment_intent: "pi_1",
    amount_total: 10_000,
    currency: "usd",
    metadata: { organizationId: orgId.toString(), creditsAmount: "10000", packId: "medium" },
    ...overrides,
  };
}

let eventCount = 0;
function event(type: string, object: unknown, id = `evt_${++eventCount}`): Stripe.Event {
  return { id, type, livemode: false, created: PERIOD_START, data: { object } } as unknown as Stripe.Event;
}
const send = (type: string, object: unknown, id?: string) =>
  handleStripeWebhookEvent(event(type, object, id), db);

const account = () => db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
const ledger = () =>
  db.collection(CREDIT_USAGE_RECORDS_COLLECTION).find({ organizationId: orgId }).toArray();
const purchases = () =>
  db.collection(BILLING_COMMERCE_EVENTS_COLLECTION).find({ organizationId: orgId }).toArray();
const loggedEvent = (id: string) =>
  db.collection<{ _id: string }>(STRIPE_EVENTS_COLLECTION).findOne({ _id: id });

// ── Credit packs ───────────────────────────────────────────────────────

describe("credit pack payments", () => {
  it("adds the credits once when Stripe sends the event twice", async () => {
    await seedOrg({ creditBalance: 10 });
    await send("checkout.session.completed", packSession(), "evt_same");
    await send("checkout.session.completed", packSession(), "evt_same");

    expect((await account())?.creditBalance).toBe(10_010);
    const rows = await ledger();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: 10_000, reason: "top_up", grantKey: "stripe:checkout:cs_1" });
    expect(await purchases()).toMatchObject([
      { kind: "credit_purchase", paymentStatus: "paid", creditsAdded: 10_000, amountCents: 10_000, referenceId: "pi_1" },
    ]);
    expect(await loggedEvent("evt_same")).toMatchObject({ status: "processed", attempts: 1 });
  });

  it("adds the credits once when different events for one payment arrive together", async () => {
    await seedOrg();
    await Promise.all(
      Array.from({ length: 6 }, () => send("checkout.session.completed", packSession())),
    );
    expect((await account())?.creditBalance).toBe(10_000);
    expect(await ledger()).toHaveLength(1);
    expect(await purchases()).toHaveLength(1);
  });

  it("waits for a bank debit to be paid", async () => {
    await seedOrg();
    await send("checkout.session.completed", packSession({ payment_status: "unpaid" }));
    expect((await account())?.creditBalance).toBe(0);
    expect(await purchases()).toHaveLength(0);

    await send("checkout.session.async_payment_succeeded", packSession());
    expect((await account())?.creditBalance).toBe(10_000);
  });

  it("records a failed bank debit and adds nothing", async () => {
    await seedOrg();
    await send("checkout.session.async_payment_failed", packSession({ payment_status: "unpaid" }));
    expect((await account())?.creditBalance).toBe(0);
    expect(await purchases()).toMatchObject([{ paymentStatus: "failed" }]);
  });

  it("logs a failure, saves nothing, and works when Stripe retries", async () => {
    const session = packSession();
    await expect(send("checkout.session.completed", session, "evt_retry")).rejects.toThrow(
      "Billing account not found",
    );
    expect(await loggedEvent("evt_retry")).toMatchObject({ status: "failed", attempts: 1 });
    expect(await ledger()).toHaveLength(0);
    expect(await purchases()).toHaveLength(0);

    await seedOrg();
    await send("checkout.session.completed", session, "evt_retry");
    expect((await account())?.creditBalance).toBe(10_000);
    expect(await loggedEvent("evt_retry")).toMatchObject({ status: "processed", attempts: 2, error: null });
  });
});

// ── Subscriptions ──────────────────────────────────────────────────────

describe("subscriptions", () => {
  const started = { organizationId: "set-below", commerceEventKey: "stripe:checkout:key", plan: "starter" };
  const metadata = () => ({ ...started, organizationId: orgId.toString() });

  it("gives no plan or credits while the first payment is incomplete", async () => {
    await seedOrg();
    await send("customer.subscription.created", subscription({ status: "incomplete" }));
    expect(await account()).toMatchObject({ plan: "free", creditBalance: 0 });
    expect(await ledger()).toHaveLength(0);
  });

  it.each([
    ["the invoice first", ["invoice.paid", "customer.subscription.created"]],
    ["the subscription first", ["customer.subscription.created", "invoice.paid"]],
  ])("starts the plan and adds one month of credits with %s", async (_name, order) => {
    await seedOrg();
    const objects: Record<string, unknown> = {
      "customer.subscription.created": subscription({ metadata: metadata() }),
      "invoice.paid": invoice("in_1", "subscription_create", { metadata: metadata() }),
    };
    for (const type of order) await send(type, objects[type]);

    expect(await account()).toMatchObject({
      plan: "starter",
      status: "active",
      stripeSubscriptionId: SUB,
      creditBalance: 10_000,
      currentPeriodEndsAt: new Date(PERIOD_END * 1000),
      });
    expect((await db.collection(ORGANIZATIONS_COLLECTION).findOne({ _id: orgId }))?.plan).toBe("starter");
    expect(await ledger()).toMatchObject([{ reason: "monthly_allowance", grantKey: "stripe:invoice:in_1" }]);
    expect(await purchases()).toMatchObject([
      { kind: "plan_change", paymentStatus: "paid", planTo: "starter", creditsAdded: 10_000, amountCents: 9900 },
    ]);
  });

  it("adds a month of credits on every renewal, once each", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB, creditBalance: 500 });
    subscription({ metadata: metadata() });
    for (const id of ["in_2", "in_3", "in_3"]) {
      await send("invoice.paid", invoice(id, "subscription_cycle", { metadata: metadata() }));
    }
    expect((await account())?.creditBalance).toBe(20_500);
    const rows = await purchases();
    expect(rows.map((r) => [r.kind, r.referenceId, r.creditsAdded]).sort()).toEqual([
      ["subscription_renewal", "in_2", 10_000],
      ["subscription_renewal", "in_3", 10_000],
    ]);
  });

  it("keeps an organization's own limits on renewal", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB, limits: { maxProjects: 12 } });
    subscription();
    await send("invoice.paid", invoice("in_2", "subscription_cycle"));
    expect((await account())?.limits.maxProjects).toBe(12);
  });

  it("adds the new plan's credits when an upgrade is paid", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB, creditBalance: 100 });
    const upgrade = { ...metadata(), plan: "growth", commerceEventKey: "stripe:plan:key" };
    subscription({ metadata: upgrade }, GROWTH);
    await send(
      "invoice.paid",
      invoice("in_up", "subscription_update", { product: GROWTH, amount: 49_900, metadata: upgrade }),
    );
    expect(await account()).toMatchObject({ plan: "growth", creditBalance: 50_100 });
    expect(await purchases()).toMatchObject([
      { idempotencyKey: "stripe:plan:key", planFrom: "starter", planTo: "growth", amountCents: 49_900 },
    ]);
  });

  it("adds no credits for a part-month adjustment", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB });
    subscription({ metadata: metadata() }, GROWTH);
    await send(
      "invoice.paid",
      invoice("in_part", "subscription_update", { product: GROWTH, amount: 1300, proration: true, metadata: metadata() }),
    );
    expect(await account()).toMatchObject({ plan: "growth", creditBalance: 0 });
  });

  it("marks the account past due on a failed renewal, and active again once paid", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB });
    subscription({ status: "past_due" });
    const failed = invoice("in_2", "subscription_cycle", { overrides: { status: "open", amount_paid: 0 } });
    await send("invoice.payment_failed", failed);
    expect(await account()).toMatchObject({ plan: "starter", status: "past_due", creditBalance: 0 });

    subscription();
    await send("invoice.paid", invoice("in_2", "subscription_cycle"));
    // A late copy of the failure must not undo the payment.
    await send("invoice.payment_failed", failed);
    expect(await account()).toMatchObject({ status: "active", creditBalance: 10_000 });
    expect((await purchases()).map((r) => r.kind).sort()).toEqual(["payment_failed", "subscription_renewal"]);
  });

  it("stops the plan when retries run out, and brings it back when paid", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB });
    await send("customer.subscription.updated", subscription({ status: "unpaid" }));
    expect(await account()).toMatchObject({ plan: "free", status: "past_due", stripeSubscriptionId: SUB });
    await send("customer.subscription.updated", subscription());
    expect(await account()).toMatchObject({ plan: "starter", status: "active" });
  });

  it("records a planned cancellation, then moves to Free and keeps the credits", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB, creditBalance: 700 });
    await send("customer.subscription.updated", subscription({ cancel_at_period_end: true }));
    expect(await account()).toMatchObject({ plan: "starter", cancelAtPeriodEnd: true });

    // Stripe calls without an organization; the log lines get it from the subscription.
    const loggedOrg = await withRequestContext(async () => {
      await send("customer.subscription.deleted", subscription({ status: "canceled" }));
      return asyncLocalStorage.getStore()?.orgId;
    });
    expect(loggedOrg).toBe(orgId.toString());
    expect(await account()).toMatchObject({
      plan: "free",
      status: "cancelled",
      stripeSubscriptionId: null,
      creditBalance: 700,
    });

    // An older "updated" event arriving late must not bring the plan back.
    await send("customer.subscription.updated", { id: SUB });
    expect(await account()).toMatchObject({ plan: "free", status: "cancelled" });
  });

  it("keeps the current plan when an older subscription ends", async () => {
    await seedOrg({ plan: "growth", stripeSubscriptionId: "sub_new" });
    await send("customer.subscription.deleted", subscription({ status: "canceled" }));
    expect(await account()).toMatchObject({ plan: "growth", stripeSubscriptionId: "sub_new" });
  });

  it("keeps the first plan if a second live subscription appears", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB });
    subscription();
    await send("customer.subscription.created", subscription({ id: "sub_2" }, GROWTH));
    expect(await account()).toMatchObject({ plan: "starter", stripeSubscriptionId: SUB });
  });

  it("fails, so Stripe retries, when a paid plan isn't in the catalog", async () => {
    await seedOrg();
    subscription({ metadata: metadata() }, "prod_unknown");
    const inv = invoice("in_1", "subscription_create", { product: "prod_unknown", metadata: metadata() });
    await expect(send("invoice.paid", inv)).rejects.toThrow("No plan matches");
  });

  it("leaves subscriptions made by hand in Stripe alone", async () => {
    await seedOrg({ plan: "enterprise" });
    subscription({}, "prod_custom");
    await send("invoice.paid", invoice("in_1", "subscription_create", { product: "prod_custom" }));
    expect(await account()).toMatchObject({ plan: "enterprise", creditBalance: 0 });
  });
});

// ── Routes ─────────────────────────────────────────────────────────────

function call(handler: (ctx: never) => Promise<Response>, body: unknown): Promise<Response> {
  const request = new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) });
  return handler({ params: { orgId: orgId.toString() }, request } as never);
}
const urls = { successUrl: "http://localhost/ok", cancelUrl: "http://localhost/no" };

describe("POST billing/checkout", () => {
  const checkout = async (body: unknown) =>
    call((await import("../../../pages/api/orgs/[orgId]/billing/checkout.js")).POST, { ...urls, ...(body as object) });

  it("takes the price and credits from the server, whatever the browser sends", async () => {
    await seedOrg();
    const res = await checkout({
      mode: "one_time",
      packId: "medium",
      priceId: "price_cheapest",
      creditsAmount: 9_999_999,
    });
    expect(res.status).toBe(201);
    const [params] = stripeApi.createCheckout.mock.calls[0];
    expect(params.line_items).toEqual([{ price: "price_credits_medium", quantity: 1 }]);
    expect(params.metadata.creditsAmount).toBe("10000");
  });

  it.each([
    [{ mode: "one_time", priceId: "price_credits_medium", creditsAmount: 5 }, "INVALID_PACK"],
    [{ mode: "subscription", priceId: "price_plan_starter_monthly" }, "INVALID_PLAN"],
    [{ mode: "subscription", plan: "enterprise" }, "INVALID_PLAN"],
  ])("refuses %j", async (body, code) => {
    await seedOrg();
    const res = await checkout(body);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe(code);
    expect(stripeApi.createCheckout).not.toHaveBeenCalled();
  });

  it.each([
    ["is missing", {}],
    ["charges something else", { credits_medium: 5_000 }],
  ])("doesn't open a payment page when Stripe's price %s", async (_name, prices) => {
    await seedOrg();
    stripeApi.listPrices.mockImplementation(async ({ lookup_keys: [key] }) => {
      const amount = (prices as Record<string, number>)[key];
      return { data: amount ? [{ id: "price_old", unit_amount: amount, currency: "usd" }] : [] };
    });
    expect((await checkout({ mode: "one_time", packId: "medium" })).status).toBe(500);
    expect(stripeApi.createCheckout).not.toHaveBeenCalled();
  });

  it("refuses a second subscription", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB });
    const res = await checkout({ mode: "subscription", plan: "growth" });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("SUBSCRIPTION_EXISTS");
  });

  it("uses one Stripe customer when two checkouts start at once", async () => {
    await seedOrg({ stripeCustomerId: undefined });
    let n = 0;
    stripeApi.createCustomer.mockImplementation(async () => ({ id: `cus_race_${++n}` }));
    const ids = await Promise.all([1, 2].map(() => getOrCreateStripeCustomer({ orgId, db })));
    expect(new Set(ids).size).toBe(1);
    expect((await account())?.stripeCustomerId).toBe(ids[0]);
  });
});

describe("POST billing/subscription/change-plan", () => {
  const upgrade = async () =>
    call((await import("../../../pages/api/orgs/[orgId]/billing/subscription/change-plan.js")).POST, { plan: "growth" });

  it("charges the full new price now, and changes nothing until it is paid", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB });
    stripeApi.updateSubscription.mockResolvedValue(subscription());
    const res = await upgrade();
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("updated");

    const [, params, options] = stripeApi.updateSubscription.mock.calls[1];
    expect(params).toMatchObject({
      items: [{ id: "si_1", price: "price_plan_growth_monthly" }],
      billing_cycle_anchor: "now",
      proration_behavior: "none",
      payment_behavior: "pending_if_incomplete",
    });
    expect(options.idempotencyKey).toBe(`stripe:plan:${SUB}:price_plan_growth_monthly:${PERIOD_START}`);
    expect(await account()).toMatchObject({ plan: "starter", creditBalance: 0 });
    expect(await purchases()).toMatchObject([{ paymentStatus: "pending", planTo: "growth" }]);
  });

  it("returns the payment link when the card is declined", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB });
    const waiting = {
      pending_update: { expires_at: PERIOD_END },
      latest_invoice: { hosted_invoice_url: "https://pay.test/in" },
    } as unknown as Partial<Stripe.Subscription>;
    subscription();
    stripeApi.updateSubscription.mockImplementation(async () => subscription(waiting));
    expect(await (await upgrade()).json()).toMatchObject({
      status: "payment_required",
      paymentUrl: "https://pay.test/in",
    });
    // Asking again returns the same link instead of charging again.
    stripeApi.updateSubscription.mockClear();
    expect((await (await upgrade()).json()).status).toBe("payment_required");
    expect(stripeApi.updateSubscription).not.toHaveBeenCalled();
  });

  it("doesn't charge again when Stripe already has the new plan", async () => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB });
    subscription({}, GROWTH);
    expect((await (await upgrade()).json()).status).toBe("already_on_plan");
    expect(stripeApi.updateSubscription).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: "past_due" }, "PAYMENT_OVERDUE"],
    [{ cancel_at_period_end: true }, "CANCEL_SCHEDULED"],
  ] as const)("refuses when the subscription has %j", async (state, code) => {
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB });
    subscription(state);
    const res = await upgrade();
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe(code);
    expect(stripeApi.updateSubscription).not.toHaveBeenCalled();
  });
});

/** A schedule that moves the subscription to `product` when the paid month ends. */
function schedule(product: string) {
  const phase = (start_date: number, soldAs: string) => ({ start_date, items: [{ price: { product: soldAs } }] });
  const planned = {
    id: "sub_sched_1",
    subscription: SUB,
    released_subscription: null,
    phases: [phase(PERIOD_START, GROWTH), phase(PERIOD_END, product)],
  };
  stripeApi.schedules.set(planned.id, planned);
  return planned;
}

describe("moving to a lower plan", () => {
  const route = "../../../pages/api/orgs/[orgId]/billing/subscription";
  const downgrade = async () => call((await import(`${route}/change-plan.ts`)).POST, { plan: "starter" });
  const onGrowth = { plan: "growth", stripeSubscriptionId: SUB, creditBalance: 7 };

  it("starts at the next renewal and charges nothing now", async () => {
    await seedOrg(onGrowth);
    subscription({}, GROWTH);
    const res = await downgrade();
    expect(await res.json()).toMatchObject({ status: "scheduled", effectiveAt: new Date(PERIOD_END * 1000).toISOString() });

    const [id, params] = stripeApi.updateSchedule.mock.calls[0];
    expect(id).toBe("sub_sched_1");
    expect(params).toMatchObject({
      end_behavior: "release",
      phases: [
        { items: [{ price: "price_any" }], start_date: PERIOD_START, end_date: PERIOD_END },
        { items: [{ price: "price_plan_starter_monthly" }], proration_behavior: "none" },
      ],
    });
    expect(stripeApi.updateSubscription).not.toHaveBeenCalled();
    expect(await account()).toMatchObject({ plan: "growth", scheduledPlan: "starter", creditBalance: 7 });
    expect(await purchases()).toEqual([]);
  });

  it.each([
    [{ status: "past_due" }, "PAYMENT_OVERDUE"],
    [{ cancel_at_period_end: true }, "CANCEL_SCHEDULED"],
    // How Stripe's own portal page can cancel.
    [{ cancel_at: PERIOD_END }, "CANCEL_SCHEDULED"],
  ] as const)("is refused when the subscription has %j", async (state, code) => {
    await seedOrg(onGrowth);
    subscription(state, GROWTH);
    const res = await downgrade();
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe(code);
    expect(stripeApi.createSchedule).not.toHaveBeenCalled();
  });

  it("changes the plan, and adds the lower plan's credits, when the renewal is paid", async () => {
    await seedOrg({ ...onGrowth, scheduledPlan: "starter" });
    const sub = subscription({}, STARTER);
    await send("customer.subscription.updated", sub);
    await send("invoice.paid", invoice("in_low", "subscription_cycle"));
    expect(await account()).toMatchObject({ plan: "starter", scheduledPlan: null, creditBalance: 10_007 });
  });

  it("shows a move planned or dropped in the Stripe Dashboard", async () => {
    await seedOrg(onGrowth);
    subscription({ schedule: "sub_sched_1" }, GROWTH);
    const planned = schedule(STARTER);
    await send("subscription_schedule.updated", planned);
    expect((await account())?.scheduledPlan).toBe("starter");

    subscription({}, GROWTH);
    await send("subscription_schedule.released", { ...planned, subscription: null, released_subscription: SUB });
    expect((await account())?.scheduledPlan).toBeNull();
  });

  it("doesn't call a schedule's current plan a planned one", async () => {
    await seedOrg(onGrowth);
    const sub = subscription({ schedule: "sub_sched_1" }, STARTER);
    sub.items.data[0].current_period_start = PERIOD_END;
    schedule(STARTER);
    await send("customer.subscription.updated", sub);
    expect(await account()).toMatchObject({ plan: "starter", scheduledPlan: null });
  });

  it.each(["cancel", "reactivate"])("%s takes the subscription off its schedule", async (action) => {
    await seedOrg({ ...onGrowth, scheduledPlan: "starter" });
    subscription({ schedule: "sub_sched_1" }, GROWTH);
    expect((await call((await import(`${route}/${action}.ts`)).POST, {})).status).toBe(200);
    expect(stripeApi.releaseSchedule).toHaveBeenCalledWith("sub_sched_1");
    expect(await account()).toMatchObject({ scheduledPlan: null, cancelAtPeriodEnd: action === "cancel" });
    expect(stripeApi.updateSubscription).toHaveBeenCalledTimes(action === "cancel" ? 1 : 0);
  });

  it.each([
    [{ cancel_at_period_end: true, cancel_at: PERIOD_END }, { cancel_at_period_end: false }],
    [{ cancel_at: PERIOD_END }, { cancel_at: "", proration_behavior: "none" }],
  ])("reactivate undoes %j", async (state, params) => {
    await seedOrg({ ...onGrowth, cancelAtPeriodEnd: true });
    subscription(state, GROWTH);
    await call((await import(`${route}/reactivate.ts`)).POST, {});
    expect(stripeApi.updateSubscription).toHaveBeenCalledWith(SUB, params);
  });
});

describe("GET billing/purchases", () => {
  const get = async (query = "") => {
    const { GET } = await import("../../../pages/api/orgs/[orgId]/billing/purchases.js");
    const request = new Request(`http://localhost/${query}`);
    return GET({ params: { orgId: orgId.toString() }, request } as never);
  };

  it("follows a checkout from the page the buyer returns to until it is paid", async () => {
    await seedOrg();
    const { POST } = await import("../../../pages/api/orgs/[orgId]/billing/checkout.js");
    await call(POST, { ...urls, mode: "one_time", packId: "medium" });
    const [{ success_url, metadata }] = stripeApi.createCheckout.mock.calls[0];
    const key = new URL(success_url).searchParams.get("purchase") ?? "";
    const state = async () => (await get(`?key=${encodeURIComponent(key)}`)).json();

    expect(await state()).toMatchObject({ paymentStatus: "pending" });
    expect(await (await get()).json()).toEqual({ purchases: [], total: 0 });

    await send("checkout.session.completed", packSession({ metadata }));
    expect(await state()).toMatchObject({ paymentStatus: "paid", creditsAdded: 10_000 });
    const { purchases: list, total } = await (await get()).json();
    expect(total).toBe(1);
    expect(list[0]).toMatchObject({ kind: "credit_purchase", amountCents: 10_000 });
    expect(list[0]).not.toHaveProperty("note");
  });

  it("doesn't show another organization's purchase", async () => {
    await seedOrg();
    await db.collection(BILLING_COMMERCE_EVENTS_COLLECTION).insertOne({ organizationId: new ObjectId(), idempotencyKey: "theirs", paymentStatus: "paid" });
    expect((await get("?key=theirs")).status).toBe(404);
  });
});

describe("POST billing/confirm, when the webhook never came", () => {
  const confirm = async (body: object = {}) => {
    const { POST } = await import("../../../pages/api/orgs/[orgId]/billing/confirm.js");
    return (await call(POST, body)).json();
  };
  async function startCheckout(item: object) {
    const { POST } = await import("../../../pages/api/orgs/[orgId]/billing/checkout.js");
    await call(POST, { ...urls, ...item });
    const [{ metadata }] = stripeApi.createCheckout.mock.calls[0];
    return metadata as Record<string, string>;
  }
  const age = (ms: number) =>
    db.collection(BILLING_COMMERCE_EVENTS_COLLECTION).updateMany({}, { $set: { createdAt: new Date(Date.now() - ms) } });

  it("adds a paid pack's credits once, however often it is asked and even if the webhook comes later", async () => {
    await seedOrg();
    const metadata = await startCheckout({ mode: "one_time", packId: "medium" });
    const key = metadata.commerceEventKey;
    stripeApi.checkouts.set("cs_new", packSession({ id: "cs_new", status: "open", payment_status: "unpaid", metadata }));
    expect(await confirm({ key })).toEqual({ settled: 0 });

    const paid = packSession({ id: "cs_new", metadata });
    stripeApi.checkouts.set("cs_new", paid);
    await Promise.all([confirm({ key }), confirm({ key }), send("checkout.session.completed", paid)]);
    expect(await confirm({ key })).toEqual({ settled: 0 });
    expect((await account())?.creditBalance).toBe(10_000);
    expect(await purchases()).toMatchObject([{ paymentStatus: "paid", referenceId: "pi_1" }]);
  });

  it("finds an earlier paid purchase without its key, but leaves a new one to the webhook", async () => {
    await seedOrg();
    const metadata = await startCheckout({ mode: "one_time", packId: "medium" });
    stripeApi.checkouts.set("cs_new", packSession({ id: "cs_new", metadata }));
    expect(await confirm()).toEqual({ settled: 0 });
    await age(10 * 60_000);
    expect(await confirm()).toEqual({ settled: 1 });
    expect((await account())?.creditBalance).toBe(10_000);
  });

  it("starts a paid plan", async () => {
    await seedOrg();
    const metadata = await startCheckout({ mode: "subscription", plan: "starter" });
    subscription({ metadata });
    invoice("in_1", "subscription_create", { metadata });
    stripeApi.checkouts.set("cs_new", { id: "cs_new", mode: "subscription", status: "complete", invoice: "in_1", metadata });
    expect(await confirm({ key: metadata.commerceEventKey })).toEqual({ settled: 1 });
    expect(await account()).toMatchObject({ plan: "starter", creditBalance: 10_000 });
    expect(await purchases()).toMatchObject([{ paymentStatus: "paid", planTo: "starter" }]);
  });

  it("doesn't fail when Stripe doesn't know the purchase", async () => {
    await seedOrg();
    const { commerceEventKey: key } = await startCheckout({ mode: "one_time", packId: "medium" });
    expect(await confirm({ key })).toEqual({ settled: 0 });
  });

  it("ignores another organization's purchase", async () => {
    await seedOrg();
    const metadata = await startCheckout({ mode: "one_time", packId: "medium" });
    stripeApi.checkouts.set("cs_new", packSession({ id: "cs_new", metadata }));
    await db.collection(BILLING_COMMERCE_EVENTS_COLLECTION).updateMany({}, { $set: { organizationId: new ObjectId() } });
    expect(await confirm({ key: metadata.commerceEventKey })).toEqual({ settled: 0 });
  });
});

describe("BILLING_CHECKOUT_ENABLED=false", () => {
  it("stops checkouts and upgrades, but not moving down or renewals", async () => {
    vi.stubEnv("BILLING_CHECKOUT_ENABLED", "false");
    await seedOrg({ plan: "starter", stripeSubscriptionId: SUB });
    subscription();
    const { POST: checkout } = await import("../../../pages/api/orgs/[orgId]/billing/checkout.js");
    const { POST: change } = await import("../../../pages/api/orgs/[orgId]/billing/subscription/change-plan.js");
    for (const res of [
      await call(checkout, { ...urls, mode: "one_time", packId: "medium" }),
      await call(change, { plan: "growth" }),
    ]) {
      expect(res.status).toBe(503);
      expect((await res.json()).code).toBe("SELLING_PAUSED");
    }
    expect(stripeApi.createCheckout).not.toHaveBeenCalled();
    expect(stripeApi.updateSubscription).not.toHaveBeenCalled();
    await send("invoice.paid", invoice("in_renew", "subscription_cycle"));
    expect((await account())?.creditBalance).toBe(10_000);
  });
});

describe("POST /api/webhooks/stripe", () => {
  it("refuses a live event while the key is for the sandbox", async () => {
    await seedOrg();
    const { default: StripeSdk } = await vi.importActual<typeof import("stripe")>("stripe");
    const { POST } = await import("../../../pages/api/webhooks/stripe.js");
    const body = JSON.stringify({ ...event("checkout.session.completed", packSession()), livemode: true });
    const signature = new StripeSdk("sk_test_unused").webhooks.generateTestHeaderString({ payload: body, secret: WEBHOOK_SECRET });
    const request = new Request("http://localhost/", { method: "POST", body, headers: { "stripe-signature": signature } });
    expect((await POST({ request } as never)).status).toBe(400);
    expect((await account())?.creditBalance).toBe(0);
  });

  it("accepts a signed event and refuses a forged one", async () => {
    await seedOrg();
    const { default: StripeSdk } = await vi.importActual<typeof import("stripe")>("stripe");
    const { POST } = await import("../../../pages/api/webhooks/stripe.js");
    const body = JSON.stringify(event("checkout.session.completed", packSession()));
    const signature = new StripeSdk("sk_test_unused").webhooks.generateTestHeaderString({
      payload: body,
      secret: WEBHOOK_SECRET,
    });
    const post = (header: string) =>
      POST({
        request: new Request("http://localhost/", { method: "POST", body, headers: { "stripe-signature": header } }),
      } as never);

    expect((await post("t=1,v1=forged")).status).toBe(400);
    expect((await account())?.creditBalance).toBe(0);
    expect((await post(signature)).status).toBe(200);
    expect((await account())?.creditBalance).toBe(10_000);
  });
});
