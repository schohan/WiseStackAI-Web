import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
} from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { BILLING_COMMERCE_EVENTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/commerce-event.schema.js";
import { BillingRepository } from "../../../lib/features/billing/workflows/accounts/billing.repository.js";
import { mockPayments } from "../../../lib/config.js";

let db: Db;
let testOrgId: ObjectId;
const testUserId = "507f1f77bcf86cd799439011";

const testDbRef = { current: null as Db | null };
const orgAdminCheckRef = {
  result: undefined as undefined | Record<string, unknown> | Response,
};

vi.mock("../../../lib/db-config", () => ({
  getMongoDb: () => {
    if (!testDbRef.current) throw new Error("Test db not set");
    return testDbRef.current;
  },
}));

vi.mock("../../../lib/middleware", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../lib/middleware")>();
  return {
    ...actual,
    requireAuth: () => ({ user: { id: testUserId }, session: {} }),
    resolveTenantContext: async () => testOrgId,
    requireOrgAdmin: async () => orgAdminCheckRef.result,
    requirePermission: async () => orgAdminCheckRef.result,
  };
});

beforeAll(async () => {
  db = await setupTestDb();
  testDbRef.current = db;
});

afterAll(async () => {
  await teardownTestDb();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  await clearTestDb();
  testOrgId = new ObjectId();
  orgAdminCheckRef.result = { _id: new ObjectId(), userId: new ObjectId(testUserId) };
});

describe("POST /api/orgs/:orgId/billing/mock-purchase", () => {
  it("should add credits for a valid pack", async () => {
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: testOrgId,
      plan: "free",
      limits: {},
      usage: {},
      creditBalance: 10,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const { POST } = await import(
      "../../../pages/api/orgs/[orgId]/billing/mock-purchase.js"
    );
    const res = await POST({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId: "large" }),
      }),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.added).toBe(50_000);
    expect(body.balance).toBe(50_010);
    expect(body.mock).toBe(true);

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(account?.creditBalance).toBe(50_010);

    const records = await db
      .collection(CREDIT_USAGE_RECORDS_COLLECTION)
      .find({ organizationId: testOrgId })
      .toArray();
    expect(records).toHaveLength(1);
    expect(records[0].amount).toBe(50_000);
    expect(records[0].reason).toBe("top_up");

    const purchases = await db
      .collection(BILLING_COMMERCE_EVENTS_COLLECTION)
      .find({ organizationId: testOrgId })
      .toArray();
    expect(purchases).toHaveLength(1);
    expect(purchases[0].kind).toBe("credit_purchase");
    expect(purchases[0].paymentStatus).toBe("simulated");
    expect(purchases[0].creditsAdded).toBe(50_000);
    expect(purchases[0].amountCents).toBe(50_000);
    expect(purchases[0].packId).toBe("large");
    expect(purchases[0].actorUserId?.toString()).toBe(testUserId);
  });

  it("should return 400 for invalid pack", async () => {
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: testOrgId,
      plan: "free",
      limits: {},
      usage: {},
      creditBalance: 0,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const { POST } = await import(
      "../../../pages/api/orgs/[orgId]/billing/mock-purchase.js"
    );
    const res = await POST({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId: "invalid" }),
      }),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(400);
  });

  it("should return 403 when user is not org admin", async () => {
    orgAdminCheckRef.result = new Response(
      JSON.stringify({ error: "Only organization admins can perform this action" }),
      { status: 403 },
    );

    const { POST } = await import(
      "../../../pages/api/orgs/[orgId]/billing/mock-purchase.js"
    );
    const res = await POST({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId: "100" }),
      }),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(403);
  });
});

async function insertAccount(creditBalance: number, extra: Record<string, unknown> = {}) {
  await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: testOrgId,
    plan: "free",
    limits: {},
    usage: {},
    creditBalance,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...extra,
  });
}

function jsonRequest(method: string, body: unknown) {
  return {
    params: { orgId: testOrgId.toString() },
    request: new Request("http://localhost", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  } as unknown as import("astro").APIContext;
}

describe("simulated payments switch (BILLING_MOCK_PAYMENTS)", () => {
  it("is on outside production until Stripe is set up, and off in production unless set", () => {
    vi.stubEnv("MODE", "development");
    expect(mockPayments.enabled).toBe(true);
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    expect(mockPayments.enabled).toBe(false);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    vi.stubEnv("MODE", "production");
    expect(mockPayments.enabled).toBe(false);
    vi.stubEnv("BILLING_MOCK_PAYMENTS", "true");
    expect(mockPayments.enabled).toBe(true);
    vi.stubEnv("MODE", "development");
    vi.stubEnv("BILLING_MOCK_PAYMENTS", "false");
    expect(mockPayments.enabled).toBe(false);
  });

  it("refuses a mock purchase and adds no credits when off", async () => {
    vi.stubEnv("BILLING_MOCK_PAYMENTS", "false");
    await insertAccount(10);
    const { POST } = await import("../../../pages/api/orgs/[orgId]/billing/mock-purchase.js");
    const res = await POST(jsonRequest("POST", { packId: "large" }));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("MOCK_PAYMENTS_DISABLED");
    const account = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: testOrgId });
    expect(account?.creditBalance).toBe(10);
    expect(await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).countDocuments()).toBe(0);
  });

  it("refuses a mock plan change and leaves the plan as it was when off", async () => {
    vi.stubEnv("BILLING_MOCK_PAYMENTS", "false");
    await insertAccount(10);
    const { POST } = await import("../../../pages/api/orgs/[orgId]/billing/mock-change-plan.js");
    const res = await POST(jsonRequest("POST", { plan: "growth" }));
    expect(res.status).toBe(403);
    const account = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: testOrgId });
    expect(account?.plan).toBe("free");
  });

  it("refuses to turn auto top-off on when off, but still lets it be turned off", async () => {
    vi.stubEnv("BILLING_MOCK_PAYMENTS", "false");
    await insertAccount(10, { autoTopOff: { enabled: true, threshold: 100, packId: "medium" } });
    const { PUT } = await import("../../../pages/api/orgs/[orgId]/billing/auto-top-off.js");
    const on = await PUT(jsonRequest("PUT", { enabled: true, threshold: 100, packId: "medium" }));
    expect(on.status).toBe(403);
    const off = await PUT(jsonRequest("PUT", { enabled: false }));
    expect(off.status).toBe(200);
    const account = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: testOrgId });
    expect(account?.autoTopOff?.enabled).toBe(false);
  });

  it("does not run a saved auto top-off when off, and does when on", async () => {
    await insertAccount(150, { autoTopOff: { enabled: true, threshold: 100, packId: "medium" } });
    const repo = new BillingRepository(db, testOrgId);

    vi.stubEnv("BILLING_MOCK_PAYMENTS", "false");
    expect(await repo.deductCredits(60, "quick_compare")).toBe(90);
    let account = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: testOrgId });
    expect(account?.creditBalance).toBe(90);

    vi.stubEnv("BILLING_MOCK_PAYMENTS", "true");
    await repo.deductCredits(10, "quick_compare");
    account = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: testOrgId });
    expect(account?.creditBalance).toBe(80 + 10_000);
  });
});
