/** A superadmin adds, takes away or sets a tenant's credits; every change is audited. */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { type Db, type Document, ObjectId } from "mongodb";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
} from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { BILLING_COMMERCE_EVENTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/commerce-event.schema.js";
import { BillingRepository } from "../../../lib/features/billing/workflows/accounts/billing.repository.js";
import { AUDIT_LOGS_COLLECTION } from "../../../lib/modules/audit/audit.schema.js";
import { AuditLogRepository } from "../../../lib/modules/audit/audit.repository.js";
import { CreditSpendService } from "../../../lib/features/spend/workflows/reporting/credit-spend.service.js";

const superadminId = new ObjectId();
const ref = vi.hoisted(() => ({ db: null as unknown, superadmin: true }));
const queueAutoTopOff = vi.hoisted(() => vi.fn());

vi.mock("../../../lib/db-config", () => ({ getMongoDb: () => ref.db }));
vi.mock("../../../lib/features/billing/workflows/accounts/auto-top-off-queue", () => ({ queueAutoTopOff }));
vi.mock("../../../lib/middleware", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/middleware")>()),
  requireAuth: () => ({ user: { id: superadminId.toString() }, session: {} }),
  requireSuperadmin: async () => (ref.superadmin ? undefined : new Response("{}", { status: 403 })),
}));

let db: Db;
let orgId: ObjectId;

beforeAll(async () => {
  db = await setupTestDb();
  ref.db = db;
});
afterAll(teardownTestDb);
afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  await clearTestDb();
  queueAutoTopOff.mockClear();
  ref.superadmin = true;
  orgId = new ObjectId();
  await new BillingRepository(db, orgId).create("free"); // 1,000 credits
});

async function adjust(body: unknown, org = orgId) {
  const { POST } = await import("../../../pages/api/admin/billing/[orgId]/credits.js");
  const response = await POST({
    params: { orgId: org.toString() },
    request: new Request("http://localhost/api/admin/billing/x/credits", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  } as unknown as import("astro").APIContext);
  return { status: response.status, body: await response.json() };
}

async function state() {
  const [account, ledger, events, audit] = await Promise.all([
    db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId }),
    db.collection(CREDIT_USAGE_RECORDS_COLLECTION).find({ organizationId: orgId }).sort({ _id: 1 }).toArray(),
    db.collection(BILLING_COMMERCE_EVENTS_COLLECTION).find({ organizationId: orgId }).toArray(),
    db.collection(AUDIT_LOGS_COLLECTION).find({ organizationId: orgId }).toArray(),
  ]);
  return { balance: account?.creditBalance, ledger, events, audit };
}

const ledgerSum = (rows: Document[]): number => rows.reduce((sum, row) => sum + row.amount, 0);

describe("POST /api/admin/billing/:orgId/credits", () => {
  it.each([
    { mode: "add", amount: 250, balance: 1250, change: 250, ledger: "admin_grant", kind: "admin_grant", payment: "comped" },
    { mode: "subtract", amount: 250, balance: 750, change: -250, ledger: "adjustment", kind: "admin_adjustment", payment: "not_charged" },
    { mode: "subtract", amount: 1000, balance: 0, change: -1000, ledger: "adjustment", kind: "admin_adjustment", payment: "not_charged" },
    { mode: "set", amount: 5000, balance: 5000, change: 4000, ledger: "admin_grant", kind: "admin_grant", payment: "comped" },
    { mode: "set", amount: 0, balance: 0, change: -1000, ledger: "adjustment", kind: "admin_adjustment", payment: "not_charged" },
  ])("$mode $amount leaves $balance and records it everywhere", async (c) => {
    const res = await adjust({ mode: c.mode, amount: c.amount, reason: "  Duplicate grant " });
    expect(res).toEqual({ status: 200, body: { previousBalance: 1000, balance: c.balance, change: c.change } });

    const after = await state();
    expect(after.balance).toBe(c.balance);
    expect(ledgerSum(after.ledger)).toBe(c.balance);
    expect(after.ledger.at(-1)).toMatchObject({ amount: c.change, reason: c.ledger, referenceId: "Duplicate grant" });
    expect(after.events).toHaveLength(1);
    expect(after.events[0]).toMatchObject({
      kind: c.kind,
      creditsAdded: c.change,
      paymentStatus: c.payment,
      note: "Duplicate grant",
    });
    expect(after.audit).toHaveLength(1);
    expect(after.audit[0]).toMatchObject({
      action: "billing.credit_adjust",
      actor: { userId: superadminId, type: "user" },
      before: { creditBalance: 1000 },
      after: { creditBalance: c.balance, change: c.change, mode: c.mode, reason: "Duplicate grant" },
    });
  });

  it.each([
    ["more than the balance", { mode: "subtract", amount: 1001, reason: "x" }, 409, "INSUFFICIENT_CREDITS"],
    ["the same balance", { mode: "set", amount: 1000, reason: "x" }, 409, "BALANCE_UNCHANGED"],
    ["no reason", { mode: "add", amount: 5 }, 400, "VALIDATION_ERROR"],
    ["a blank reason", { mode: "add", amount: 5, reason: "   " }, 400, "VALIDATION_ERROR"],
    ["a reason that is too long", { mode: "add", amount: 5, reason: "x".repeat(501) }, 400, "VALIDATION_ERROR"],
    ["a fraction", { mode: "add", amount: 1.5, reason: "x" }, 400, "VALIDATION_ERROR"],
    ["text for the amount", { mode: "add", amount: "5", reason: "x" }, 400, "VALIDATION_ERROR"],
    ["zero to add", { mode: "add", amount: 0, reason: "x" }, 400, "VALIDATION_ERROR"],
    ["a negative balance", { mode: "set", amount: -1, reason: "x" }, 400, "VALIDATION_ERROR"],
    ["too large an amount", { mode: "add", amount: 10_000_001, reason: "x" }, 400, "VALIDATION_ERROR"],
    ["an unknown mode", { mode: "double", amount: 5, reason: "x" }, 400, "VALIDATION_ERROR"],
    ["no mode", { amount: 5, reason: "x" }, 400, "VALIDATION_ERROR"],
  ])("refuses %s and changes nothing", async (_name, body, status, code) => {
    const res = await adjust(body);
    expect(res.status).toBe(status);
    expect(res.body.code).toBe(code);
    const after = await state();
    expect(after.balance).toBe(1000);
    expect(after.ledger).toHaveLength(1);
    expect(after.events).toHaveLength(0);
    expect(after.audit).toHaveLength(0);
  });

  it("refuses anyone but a superadmin, and an organization with no billing account", async () => {
    expect((await adjust({ mode: "add", amount: 5, reason: "x" }, new ObjectId())).status).toBe(404);
    ref.superadmin = false;
    expect((await adjust({ mode: "add", amount: 5, reason: "x" })).status).toBe(403);
    expect((await state()).balance).toBe(1000);
  });

  it("changes nothing when the audit entry can't be saved", async () => {
    vi.spyOn(AuditLogRepository.prototype, "log").mockRejectedValue(new Error("audit down"));
    expect((await adjust({ mode: "subtract", amount: 100, reason: "x" })).status).toBe(500);
    const after = await state();
    expect(after.balance).toBe(1000);
    expect(after.ledger).toHaveLength(1);
    expect(after.events).toHaveLength(0);
  });

  it("keeps the balance, ledger and audit in step when changes and a run overlap", async () => {
    const repo = new BillingRepository(db, orgId);
    const [a, b] = await Promise.all([
      adjust({ mode: "add", amount: 100, reason: "a" }),
      adjust({ mode: "subtract", amount: 300, reason: "b" }),
      repo.deductCredits(50, "benchmark_run"),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const after = await state();
    expect(after.balance).toBe(750);
    expect(ledgerSum(after.ledger)).toBe(750);
    expect(after.audit).toHaveLength(2);
  });

  it("never starts an auto top-off", async () => {
    await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne(
      { organizationId: orgId },
      { $set: { autoTopOff: { enabled: true, threshold: 500, packId: "20k" } } },
    );
    await adjust({ mode: "set", amount: 0, reason: "x" });
    const after = await state();
    expect(after.balance).toBe(0);
    expect(after.ledger).toHaveLength(2);
    expect(queueAutoTopOff).not.toHaveBeenCalled();
  });

  it("raises a balance that a refund left below zero, but can't lower it further", async () => {
    await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne(
      { organizationId: orgId },
      { $set: { creditBalance: -500 } },
    );
    expect(await adjust({ mode: "subtract", amount: 1, reason: "x" })).toMatchObject({
      status: 409,
      body: { code: "INSUFFICIENT_CREDITS", error: "Only 0 credits are left, so 1 can't be taken away." },
    });
    expect((await adjust({ mode: "add", amount: 200, reason: "x" })).body).toMatchObject({ balance: -300, change: 200 });
    expect((await adjust({ mode: "set", amount: 0, reason: "x" })).body).toMatchObject({ balance: 0, change: 300 });
  });

  it("isn't spend: it lowers credits added and leaves spend, runs and the ranking alone", async () => {
    await new BillingRepository(db, orgId).deductCredits(40, "benchmark_run");
    await adjust({ mode: "add", amount: 500, reason: "Wrong tenant" });
    await adjust({ mode: "subtract", amount: 500, reason: "Undo wrong tenant" });

    const spend = new CreditSpendService(db, orgId);
    const summary = await spend.summarize();
    expect(summary.totalSpent).toBe(40);
    expect(summary.totalAdded).toBe(1000); // the plan's first credits
    expect(summary.byReason.map((row) => row.reason)).toEqual(["benchmark_run"]);
    expect((await spend.listExecutions()).executions).toHaveLength(1);
    expect((await CreditSpendService.rankOrganizations(db))[0].creditsSpent).toBe(40);
  });
});
