/**
 * Refunds and disputes: a purchase's credits follow its money, whoever sent it back. Stripe is
 * replaced by lists that answer the way its API does.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
} from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { BillingRepository } from "../../../lib/features/billing/workflows/accounts/billing.repository.js";
import { quoteRefund } from "../../../lib/features/billing/workflows/accounts/stripe-reversals.js";
import { recordPaidCredits } from "../../../lib/features/billing/workflows/accounts/paid-credits.js";
import { listCommerceEvents } from "../../../lib/features/billing/workflows/accounts/commerce-event.repository.js";
import { handleStripeWebhookEvent } from "../../../lib/features/billing/workflows/accounts/stripe-webhooks.js";
import { CreditSpendService } from "../../../lib/features/spend/workflows/reporting/credit-spend.service.js";
import { migration051PaymentSafety } from "../../../lib/db/migrations/051-payment-safety.js";

const userId = "507f1f77bcf86cd799439011";

interface Refund { id: string; amount: number; status: string }
interface Dispute { id: string; amount: number; status: string; created: number }

const stripe = vi.hoisted(() => ({
  refunds: [] as unknown[],
  disputes: [] as unknown[],
  createRefund: vi.fn(),
  cancel: vi.fn(),
  subscription: vi.fn(),
  invoicePayments: vi.fn(),
}));
vi.mock("stripe", () => ({
  default: class {
    refunds = { list: async () => ({ data: structuredClone(stripe.refunds) }), create: stripe.createRefund };
    disputes = { list: async () => ({ data: structuredClone(stripe.disputes) }) };
    subscriptions = { cancel: stripe.cancel, retrieve: stripe.subscription };
    invoicePayments = { list: stripe.invoicePayments };
  },
}));

const sendEmail = vi.hoisted(() => vi.fn(async (_email: { to: string; subject: string }) => ({ status: "sent" as const })));
vi.mock("../../../lib/shared/email/send-email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/shared/email/send-email")>()),
  sendEmail,
}));

let db: Db;
let orgId: ObjectId;
const testDbRef = { current: null as Db | null };
vi.mock("../../../lib/db-config", () => ({ getMongoDb: () => testDbRef.current }));
vi.mock("../../../lib/middleware", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/middleware")>()),
  requireAuth: () => ({ user: { id: userId, email: "boss@example.com" }, session: {} }),
  requireSuperadmin: async () => undefined,
}));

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
  stripe.refunds = [];
  stripe.disputes = [];
  for (const fn of [stripe.createRefund, stripe.cancel, stripe.subscription, stripe.invoicePayments, sendEmail]) fn.mockClear();
  stripe.invoicePayments.mockResolvedValue({ data: [] });
  const byKey = new Set<string>();
  stripe.createRefund.mockImplementation(async ({ amount }, { idempotencyKey }) => {
    if (!byKey.has(idempotencyKey)) stripe.refunds.push({ id: `re_${byKey.add(idempotencyKey).size}`, amount, status: "succeeded" });
  });
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", plan: "free" });
  await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({ organizationId: orgId, plan: "free", creditBalance: 0, stripeCustomerId: "cus_1", status: "active" });
});

/** A $100 pack of 10,000 credits, or a plan month paid by an invoice. */
async function buy(kind: "credit_purchase" | "plan_change" = "credit_purchase", referenceId = "pi_1") {
  await recordPaidCredits(db, `stripe:test:${referenceId}`, "top_up", {
    organizationId: orgId, kind, source: "stripe", paymentStatus: "paid",
    creditsAdded: 10_000, amountCents: 10_000, currency: "usd", idempotencyKey: referenceId, referenceId,
  });
  return (await listCommerceEvents(db, orgId)).events[0].id;
}
const setBalance = async (creditBalance: number) => {
  const { creditBalance: old } = (await account())!;
  await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne({ organizationId: orgId }, { $set: { creditBalance } });
  await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertOne({ organizationId: orgId, amount: creditBalance - old, reason: "benchmark_run", createdAt: new Date() });
};
const account = () => db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
const balance = async () => (await account())?.creditBalance;
const ledgerSum = async () =>
  (await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).find({ organizationId: orgId }).toArray()).reduce((sum, row) => sum + row.amount, 0);
const purchase = async () => (await listCommerceEvents(db, orgId)).events[0];

let events = 0;
const send = (type: string) =>
  handleStripeWebhookEvent({ id: `evt_${++events}`, type, livemode: false, created: 1, data: { object: { payment_intent: "pi_1" } } } as never, db);
const refund = (amount: number, status = "succeeded", id = `re_${stripe.refunds.length}`): Refund => ({ id, amount, status });
const dispute = (status: string, amount = 10_000): Dispute => ({ id: "dp_1", amount, status, created: 1 });

describe("a refund reported by Stripe", () => {
  it("takes back its share of the credits, once, and the rest when the rest is refunded", async () => {
    await buy();
    stripe.refunds = [refund(2_500)];
    await Promise.all([send("refund.created"), send("refund.updated"), send("refund.updated")]);
    expect(await balance()).toBe(7_500);
    expect(await purchase()).toMatchObject({ refundedCents: 2_500, creditsRemoved: 2_500 });

    stripe.refunds = [...stripe.refunds, refund(7_500)];
    await send("refund.created");
    expect(await balance()).toBe(0);
    expect(await ledgerSum()).toBe(0);
  });

  it("pauses auto top-off before the balance drops, and only for a new refund", async () => {
    const id = await buy();
    const set = (autoTopOff: object) => db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne({ organizationId: orgId }, { $set: { autoTopOff } });
    const on = { enabled: true, threshold: 500, packId: "small", monthlyLimitUsd: 50 };
    await set(on);
    expect((await quoteRefund(db, orgId, new ObjectId(id))).pausesAutoTopOff).toBe(true);
    let balanceWhenPaused: number | undefined;
    const take = vi.spyOn(BillingRepository.prototype, "reversePaidCredits").mockImplementationOnce(async () => {
      expect((await account())?.autoTopOff.paused.reason).toBe("refunded");
      balanceWhenPaused = await balance();
      throw new Error("stop here");
    });
    stripe.refunds = [refund(10_000)];
    await expect(send("refund.created")).rejects.toThrow("stop here");
    take.mockRestore();
    expect(balanceWhenPaused).toBe(10_000);

    // Stripe sends the event again, the customer turns it back on, and a repeat leaves it on.
    await send("refund.created");
    expect(await balance()).toBe(0);
    await set(on);
    await send("refund.updated");
    expect((await account())?.autoTopOff).not.toHaveProperty("paused");
  });

  it("gives the credits back when the refund fails", async () => {
    await buy();
    stripe.refunds = [refund(10_000, "pending")];
    await send("refund.created");
    expect(await balance()).toBe(0);
    stripe.refunds = [refund(10_000, "failed")];
    await send("refund.failed");
    expect(await balance()).toBe(10_000);
    expect(await purchase()).toMatchObject({ refundedCents: 0, creditsRemoved: 0 });
  });

  it("can take the balance below zero, and isn't counted as spending", async () => {
    await buy();
    await setBalance(4_000);
    stripe.refunds = [refund(10_000)];
    await send("refund.created");
    expect(await balance()).toBe(-6_000);
    expect(await ledgerSum()).toBe(-6_000);
    const service = new CreditSpendService(db, orgId);
    expect(await service.summarize()).toMatchObject({ totalSpent: 6_000, totalAdded: 0 });
    expect((await service.listExecutions()).executions).toHaveLength(1);
  });

  it("finds a plan month by its invoice", async () => {
    await buy("plan_change", "in_1");
    stripe.invoicePayments.mockResolvedValue({ data: [{ invoice: "in_1" }] });
    stripe.refunds = [refund(5_000)];
    await send("refund.created");
    expect(await balance()).toBe(5_000);
  });

  it("ignores a payment the app didn't sell anything for", async () => {
    await buy("credit_purchase", "pi_other");
    stripe.refunds = [refund(10_000)];
    await send("refund.created");
    expect(await balance()).toBe(10_000);
  });
});

describe("a dispute", () => {
  beforeEach(async () => {
    const role = new ObjectId();
    await db.collection("roles").insertOne({ _id: role, name: "superadmin" });
    await db.collection("memberships").insertOne({ userId: new ObjectId(userId), roleId: role });
    await db.collection("users").insertOne({ _id: new ObjectId(userId), email: "boss@example.com" });
  });

  it("holds the credits, stops auto top-off and emails superadmins once; winning returns the credits", async () => {
    await buy();
    await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne({ organizationId: orgId }, { $set: { autoTopOff: { enabled: true, threshold: 1, packId: "small" } } });
    stripe.disputes = [dispute("needs_response")];
    await send("charge.dispute.created");
    await send("charge.dispute.created");
    expect(await account()).toMatchObject({ creditBalance: 0, autoTopOff: { paused: { reason: "disputed" } } });
    expect(await purchase()).toMatchObject({ dispute: "open", creditsRemoved: 10_000 });
    const alerts = sendEmail.mock.calls.filter(([{ to }]) => to === "boss@example.com");
    expect(alerts).toHaveLength(1);
    expect(alerts[0][0].subject).toBe("Acme disputed a $100.00 payment");

    stripe.disputes = [dispute("won")];
    await send("charge.dispute.closed");
    expect(await balance()).toBe(10_000);
    expect(await ledgerSum()).toBe(10_000);
  });

  it("keeps the credits when it is lost, and never takes more than the purchase gave", async () => {
    await buy();
    stripe.refunds = [refund(4_000)];
    stripe.disputes = [dispute("lost")];
    await send("charge.dispute.closed");
    expect(await balance()).toBe(0);
    expect(await purchase()).toMatchObject({ dispute: "lost", creditsRemoved: 10_000 });
  });

  it("does nothing for the bank's early warning", async () => {
    await buy();
    stripe.disputes = [dispute("warning_needs_response")];
    await send("charge.dispute.created");
    expect(await balance()).toBe(10_000);
  });
});

describe("refunding from the admin page", () => {
  const route = () => import("../../../pages/api/admin/billing/[orgId]/refunds.js");
  const quote = async (id: string) => {
    const { GET } = await route();
    return GET({ params: { orgId: orgId.toString() }, request: new Request(`http://localhost/?purchase=${id}`) } as never);
  };
  const post = async (body: object) => {
    const { POST } = await route();
    return POST({ params: { orgId: orgId.toString() }, request: new Request("http://localhost/", { method: "POST", body: JSON.stringify({ revision: 0, requestId: "r1", ...body }) }) } as never);
  };

  it("suggests the unused part, refunds it and takes back those credits", async () => {
    const purchaseId = await buy();
    await setBalance(4_000);
    expect(await (await quote(purchaseId)).json()).toMatchObject({ refundableCents: 10_000, suggestedCents: 4_000, canEndPlan: false });
    expect((await post({ purchaseId, amountCents: 4_000 })).status).toBe(200);
    expect(await balance()).toBe(0);
    expect(await (await quote(purchaseId)).json()).toMatchObject({ refundableCents: 6_000, suggestedCents: 0, credits: 6_000 });
    expect(await db.collection("auditLogs").countDocuments({ action: "billing.refund" })).toBe(1);
  });

  it("refunds once when the button is pressed twice", async () => {
    const purchaseId = await buy();
    await Promise.all([post({ purchaseId, amountCents: 1_000 }), post({ purchaseId, amountCents: 1_000 })]);
    expect(await post({ purchaseId, amountCents: 2_000 })).toMatchObject({ status: 409 });
    expect(stripe.refunds).toHaveLength(1);
    expect(await balance()).toBe(9_000);
    expect((await post({ purchaseId, amountCents: 2_000, revision: 1 })).status).toBe(200);
    expect(await balance()).toBe(7_000);
  });

  it("refunds a plan month and can end the plan now", async () => {
    const purchaseId = await buy("plan_change", "in_1");
    await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne({ organizationId: orgId }, { $set: { plan: "starter", stripeSubscriptionId: "sub_1" } });
    stripe.invoicePayments.mockResolvedValue({ data: [{ invoice: "in_1", payment: { type: "payment_intent", payment_intent: "pi_1" } }] });
    stripe.subscription.mockResolvedValue({ id: "sub_1", customer: "cus_1", status: "canceled" });
    expect(await (await quote(purchaseId)).json()).toMatchObject({ canEndPlan: true });
    expect(await (await post({ purchaseId, amountCents: 10_000, endPlan: true })).json()).toEqual({ refundedCents: 10_000, planEnded: true });
    expect(stripe.cancel).toHaveBeenCalledWith("sub_1");
    expect(await account()).toMatchObject({ plan: "free", creditBalance: 0, stripeSubscriptionId: null });
  });

  it.each([0, -5, 10_001, 10.5])("refuses to refund %s cents", async (amountCents) => {
    const purchaseId = await buy();
    expect((await post({ purchaseId, amountCents })).status).toBe(400);
    expect(stripe.createRefund).not.toHaveBeenCalled();
  });

  it("refuses a disputed purchase and another organization's", async () => {
    const purchaseId = await buy();
    stripe.disputes = [dispute("needs_response")];
    await send("charge.dispute.created");
    expect((await quote(purchaseId)).status).toBe(409);
    orgId = new ObjectId();
    expect((await quote(purchaseId)).status).toBe(404);
  });

  it("passes on why Stripe refused", async () => {
    const purchaseId = await buy();
    stripe.createRefund.mockRejectedValue(new Error("Your balance is too low"));
    const res = await post({ purchaseId, amountCents: 1_000 });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("Your balance is too low");
    expect(await balance()).toBe(10_000);
  });
});
