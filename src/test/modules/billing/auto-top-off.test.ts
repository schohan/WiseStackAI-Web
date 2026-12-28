/**
 * Auto top-off: agreeing to it, charging the saved card once, and stopping when a charge fails or the
 * monthly limit is reached. Stripe is replaced by functions that answer the way its API does.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import Stripe from "stripe";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import { runAutoTopOff } from "../../../lib/features/billing/workflows/accounts/auto-top-off.js";
import { AUTO_TOP_OFF_JOB } from "../../../lib/features/billing/workflows/accounts/auto-top-off-queue.js";
import { BillingRepository } from "../../../lib/features/billing/workflows/accounts/billing.repository.js";
import { BILLING_ACCOUNTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { BILLING_COMMERCE_EVENTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/commerce-event.schema.js";
import { handleStripeWebhookEvent } from "../../../lib/features/billing/workflows/accounts/stripe-webhooks.js";
import { migration051PaymentSafety } from "../../../lib/db/migrations/051-payment-safety.js";
import { migration042JobQueue } from "../../../lib/db/migrations/042-job-queue.js";
import { JOB_QUEUE_COLLECTION } from "../../../lib/modules/job-queue/job-queue.schema.js";
import { NOTIFICATIONS_COLLECTION } from "../../../lib/modules/notification/notification.service.js";

const userId = "507f1f77bcf86cd799439011";
const CARD = { id: "pm_1", card: { brand: "visa", last4: "4242" } };

const api = vi.hoisted(() => ({
  customer: vi.fn(),
  updateCustomer: vi.fn(),
  subscription: vi.fn(),
  setupIntent: vi.fn(),
  checkout: vi.fn(),
  pay: vi.fn(),
}));

vi.mock("stripe", async (importOriginal) => {
  const { default: RealStripe } = await importOriginal<typeof import("stripe")>();
  return {
    default: class {
      static errors = RealStripe.errors;
      customers = { retrieve: api.customer, update: api.updateCustomer };
      subscriptions = { retrieve: api.subscription };
      setupIntents = { retrieve: api.setupIntent };
      checkout = { sessions: { create: api.checkout } };
      paymentIntents = { create: api.pay };
    },
  };
});

let db: Db;
let orgId: ObjectId;
const testDbRef = { current: null as Db | null };
vi.mock("../../../lib/db-config", () => ({ getMongoDb: () => testDbRef.current }));
vi.mock("../../../lib/middleware", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/middleware")>()),
  requireAuth: () => ({ user: { id: userId, email: "admin@example.com" }, session: {} }),
  resolveTenantContext: async () => orgId,
  requirePermission: async () => undefined,
}));
vi.mock("../../../lib/modules/notification/notification-recipients", () => ({
  orgMembersWithPermission: async () => [new ObjectId(userId)],
}));

beforeAll(async () => {
  db = await setupTestDb();
  testDbRef.current = db;
  await migration051PaymentSafety.up(db);
  await migration042JobQueue.up(db);
});
afterAll(teardownTestDb);
afterEach(() => vi.unstubAllEnvs());

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
  for (const fn of Object.values(api)) fn.mockReset();
  api.customer.mockResolvedValue({ invoice_settings: { default_payment_method: CARD } });
  api.checkout.mockResolvedValue({ id: "cs_1", url: "https://pay.test/card" });
  // Like Stripe, the same key gives the same payment instead of a second charge.
  const payments = new Map<string, unknown>();
  api.pay.mockImplementation(async (params, { idempotencyKey }) => {
    if (!payments.has(idempotencyKey)) {
      payments.set(idempotencyKey, { ...params, id: `pi_${payments.size + 1}`, status: "succeeded", amount_received: params.amount });
    }
    return payments.get(idempotencyKey);
  });
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubEnv("BILLING_MOCK_PAYMENTS", "false");
});

const ON = {
  enabled: true,
  threshold: 500,
  packId: "small",
  monthlyLimitUsd: 50,
  consent: { userId: new ObjectId(userId), at: new Date(), text: "I agree" },
};

async function seed(creditBalance: number, autoTopOff: object | null = ON, account: object = {}) {
  await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: orgId,
    plan: "free",
    creditBalance,
    stripeCustomerId: "cus_1",
    status: "active",
    ...(autoTopOff && { autoTopOff }),
    ...account,
  });
}
const account = () => db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
const jobs = () => db.collection(JOB_QUEUE_COLLECTION).find({ type: AUTO_TOP_OFF_JOB }).toArray();
const purchases = () => db.collection(BILLING_COMMERCE_EVENTS_COLLECTION).find({ organizationId: orgId }).toArray();
const notices = () => db.collection(NOTIFICATIONS_COLLECTION).find({ organizationId: orgId }).toArray();
const declined = (code: string) =>
  new Stripe.errors.StripeCardError({ type: "card_error", code, message: "no" } as never);

async function put(body: object) {
  const { PUT } = await import("../../../pages/api/orgs/[orgId]/billing/auto-top-off.js");
  const request = new Request("http://localhost/", { method: "PUT", body: JSON.stringify(body) });
  return PUT({ params: { orgId: orgId.toString() }, request } as never);
}
const settings = {
  enabled: true, threshold: 500, packId: "small", monthlyLimitUsd: 50, agreed: true, returnUrl: "http://localhost/billing",
};

describe("turning auto top-off on", () => {
  it.each([
    [{ agreed: false }, "CONSENT_REQUIRED"],
    // One pack must lift the balance over the threshold, or every run would buy another.
    [{ threshold: 2_500 }, "INVALID_SETTINGS"],
    [{ monthlyLimitUsd: 24 }, "INVALID_SETTINGS"],
    [{ packId: "free" }, "INVALID_SETTINGS"],
  ])("refuses %j", async (change, code) => {
    await seed(10, null);
    const res = await put({ ...settings, ...change });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe(code);
    expect((await account())?.autoTopOff).toBeUndefined();
  });

  it("stores who agreed to what, and tops up at once when the balance is already low", async () => {
    await seed(10, null);
    expect(await (await put(settings)).json()).toEqual({ status: "on" });
    const saved = (await account())?.autoTopOff;
    expect(saved).toMatchObject({ enabled: true, monthlyLimitUsd: 50 });
    expect(saved.consent.userId.toString()).toBe(userId);
    expect(saved.consent.text).toContain("$25 for 2,500 credits each time our balance is 500 credits or less");
    expect(await jobs()).toHaveLength(1);
  });

  it("waits for a card when there is none, then turns on", async () => {
    await seed(10, null);
    api.customer.mockResolvedValue({ invoice_settings: { default_payment_method: null } });
    expect(await (await put(settings)).json()).toEqual({ status: "card_required", url: "https://pay.test/card" });
    expect((await account())?.autoTopOff).toMatchObject({ enabled: false, awaitingCard: "cs_1" });
    expect(await jobs()).toEqual([]);

    const [{ metadata }] = api.checkout.mock.calls[0];
    api.setupIntent.mockResolvedValue({ payment_method: "pm_new" });
    const session = { id: "cs_1", mode: "setup", status: "complete", customer: "cus_1", setup_intent: "seti_1", metadata };
    await handleStripeWebhookEvent({ id: "evt_1", type: "checkout.session.completed", data: { object: session } } as never, db);
    expect(api.updateCustomer).toHaveBeenCalledWith("cus_1", { invoice_settings: { default_payment_method: "pm_new" } });
    const saved = (await account())?.autoTopOff;
    expect(saved.enabled).toBe(true);
    expect(saved).not.toHaveProperty("awaitingCard");
    expect(await jobs()).toHaveLength(1);
  });

  it("can always be turned off", async () => {
    await seed(10);
    expect((await put({ enabled: false })).status).toBe(200);
    await new BillingRepository(db, orgId).deductCredits(5, "quick_compare");
    expect(await jobs()).toEqual([]);
  });
});

describe("spending credits", () => {
  it("queues one top-off however many runs end at once", async () => {
    await seed(600);
    const repo = new BillingRepository(db, orgId);
    await repo.deductCredits(50, "quick_compare");
    expect(await jobs()).toEqual([]);
    await Promise.all(Array.from({ length: 5 }, () => repo.deductCredits(20, "quick_compare")));
    expect(await jobs()).toHaveLength(1);
  });

  it.each([
    ["paused", { ...ON, paused: { reason: "declined", at: new Date() } }],
    ["never agreed to", { enabled: true, threshold: 500, packId: "small" }],
  ])("charges nothing when it is %s", async (_name, autoTopOff) => {
    await seed(100, autoTopOff);
    await runAutoTopOff(db, orgId, "a1");
    expect(api.pay).not.toHaveBeenCalled();
  });
});

describe("charging", () => {
  it("charges the saved card once and adds the credits once, even when run again", async () => {
    await seed(100);
    await runAutoTopOff(db, orgId, "a1");
    expect((await account())?.creditBalance).toBe(2_600);
    const [params, options] = api.pay.mock.calls[0];
    expect(params).toMatchObject({ amount: 2_500, customer: "cus_1", payment_method: "pm_1", off_session: true, confirm: true });
    expect(options.idempotencyKey).toBe("stripe:auto-top-off:a1");

    // The credits were spent before a replacement worker ran the same job, and Stripe's event came too.
    await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne({ organizationId: orgId }, { $set: { creditBalance: 100 } });
    await runAutoTopOff(db, orgId, "a1");
    const payment = { ...params, id: "pi_1", status: "succeeded", amount_received: 2_500 };
    await handleStripeWebhookEvent({ id: "evt_1", type: "payment_intent.succeeded", data: { object: payment } } as never, db);
    expect((await account())?.creditBalance).toBe(100);
    expect(await purchases()).toMatchObject([{ paymentStatus: "paid", automatic: true, creditsAdded: 2_500, referenceId: "pi_1" }]);
  });

  it("adds the credits from the webhook when the worker died after charging", async () => {
    await seed(100);
    const metadata = { purpose: "auto_top_off", organizationId: orgId.toString(), packId: "small", creditsAmount: "2500", attempt: "a1" };
    const payment = { id: "pi_9", status: "succeeded", amount_received: 2_500, currency: "usd", metadata };
    await handleStripeWebhookEvent({ id: "evt_1", type: "payment_intent.succeeded", data: { object: payment } } as never, db);
    expect((await account())?.creditBalance).toBe(2_600);
  });

  it("leaves other payments' events alone", async () => {
    await seed(100);
    const payment = { id: "pi_9", status: "succeeded", amount_received: 2_500, currency: "usd", metadata: {} };
    await handleStripeWebhookEvent({ id: "evt_1", type: "payment_intent.succeeded", data: { object: payment } } as never, db);
    expect((await account())?.creditBalance).toBe(100);
  });

  it("falls back to the subscription's card", async () => {
    await seed(100, ON, { stripeSubscriptionId: "sub_1" });
    api.customer.mockResolvedValue({ invoice_settings: { default_payment_method: null } });
    api.subscription.mockResolvedValue({ default_payment_method: { id: "pm_sub", card: CARD.card } });
    await runAutoTopOff(db, orgId, "a1");
    expect(api.pay.mock.calls[0][0].payment_method).toBe("pm_sub");
  });

  it.each([
    ["card_declined", "declined"],
    ["authentication_required", "needs_approval"],
  ])("pauses and tells the billing admins on %s", async (code, reason) => {
    await seed(100);
    api.pay.mockRejectedValue(declined(code));
    await runAutoTopOff(db, orgId, "a1");
    await runAutoTopOff(db, orgId, "a2");
    expect(api.pay).toHaveBeenCalledTimes(1);
    expect(await account()).toMatchObject({ creditBalance: 100, autoTopOff: { paused: { reason } } });
    expect(await purchases()).toMatchObject([{ paymentStatus: "failed" }]);
    expect(await notices()).toMatchObject([{ title: "Auto top-off is paused" }]);

    // Turning it on again clears the pause.
    await put(settings);
    expect((await account())?.autoTopOff).not.toHaveProperty("paused");
  });

  it("pauses when no card is saved any more", async () => {
    await seed(100);
    api.customer.mockResolvedValue({ invoice_settings: { default_payment_method: null } });
    await runAutoTopOff(db, orgId, "a1");
    expect((await account())?.autoTopOff.paused.reason).toBe("no_card");
  });

  it("stops at the monthly limit and says so once", async () => {
    await seed(100);
    const spend = () => db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne({ organizationId: orgId }, { $set: { creditBalance: 100 } });
    for (const attempt of ["a1", "a2", "a3", "a4"]) {
      await runAutoTopOff(db, orgId, attempt);
      await spend();
    }
    expect(api.pay).toHaveBeenCalledTimes(2);
    expect(await notices()).toMatchObject([{ title: "Auto top-off reached its monthly limit" }]);
  });

  it("charges nothing while selling is switched off", async () => {
    vi.stubEnv("BILLING_CHECKOUT_ENABLED", "false");
    await seed(100);
    await runAutoTopOff(db, orgId, "a1");
    expect(api.pay).not.toHaveBeenCalled();
  });

  it("charges nothing for a suspended organization", async () => {
    await seed(100);
    await db.collection("organizations").insertOne({ _id: orgId, status: "suspended" });
    await runAutoTopOff(db, orgId, "a1");
    expect(api.pay).not.toHaveBeenCalled();
  });

  it("lets the job retry when Stripe can't be reached", async () => {
    await seed(100);
    api.pay.mockRejectedValue(new Error("offline"));
    await expect(runAutoTopOff(db, orgId, "a1")).rejects.toThrow("offline");
    expect((await account())?.autoTopOff).not.toHaveProperty("paused");
  });
});
