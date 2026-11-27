import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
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
  };
});

beforeAll(async () => {
  db = await setupTestDb();
  testDbRef.current = db;
});

afterAll(async () => {
  await teardownTestDb();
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
        body: JSON.stringify({ packId: "120k" }),
      }),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.added).toBe(120_000);
    expect(body.balance).toBe(120_010);
    expect(body.mock).toBe(true);

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(account?.creditBalance).toBe(120_010);

    const records = await db
      .collection(CREDIT_USAGE_RECORDS_COLLECTION)
      .find({ organizationId: testOrgId })
      .toArray();
    expect(records).toHaveLength(1);
    expect(records[0].amount).toBe(120_000);
    expect(records[0].reason).toBe("top_up");

    const purchases = await db
      .collection(BILLING_COMMERCE_EVENTS_COLLECTION)
      .find({ organizationId: testOrgId })
      .toArray();
    expect(purchases).toHaveLength(1);
    expect(purchases[0].kind).toBe("credit_purchase");
    expect(purchases[0].paymentStatus).toBe("simulated");
    expect(purchases[0].creditsAdded).toBe(120_000);
    expect(purchases[0].amountCents).toBe(50_000);
    expect(purchases[0].packId).toBe("120k");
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
