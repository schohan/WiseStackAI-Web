import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import {
  listCommerceEvents,
  recordCommerceEvent,
} from "../../../lib/features/billing/workflows/accounts/commerce-event.repository.js";

let db: Db;
let testOrgId: ObjectId;
const superadminId = new ObjectId();

const testDbRef = { current: null as Db | null };
const superadminAllowed = { value: true };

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
    requireAuth: () => ({ user: { id: superadminId.toString() }, session: {} }),
    requireSuperadmin: async () =>
      superadminAllowed.value
        ? undefined
        : new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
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
  superadminAllowed.value = true;
});

describe("recordCommerceEvent", () => {
  it("settles a pending purchase instead of inserting a second row", async () => {
    const key = "stripe:checkout:test";
    const pending = await recordCommerceEvent(db, {
      organizationId: testOrgId,
      kind: "credit_purchase",
      source: "stripe",
      paymentStatus: "pending",
      creditsAdded: 20_000,
      amountCents: null,
      currency: "usd",
      packId: "20k",
      actorUserId: superadminId,
      idempotencyKey: key,
      referenceId: "cs_pending",
      note: "Checkout started",
    });

    const paid = await recordCommerceEvent(db, {
      organizationId: testOrgId,
      kind: "credit_purchase",
      source: "stripe",
      paymentStatus: "paid",
      creditsAdded: 20_000,
      amountCents: 10_000,
      currency: "USD",
      idempotencyKey: key,
      referenceId: "pi_paid",
      note: null,
    });

    expect(paid._id.toString()).toBe(pending._id.toString());
    expect(paid.paymentStatus).toBe("paid");
    expect(paid.amountCents).toBe(10_000);
    expect(paid.currency).toBe("usd");
    expect(paid.referenceId).toBe("pi_paid");
    expect(paid.settledAt).toBeInstanceOf(Date);

    const again = await recordCommerceEvent(db, {
      organizationId: testOrgId,
      kind: "credit_purchase",
      source: "stripe",
      paymentStatus: "paid",
      creditsAdded: 20_000,
      amountCents: 10_000,
      idempotencyKey: key,
      referenceId: "pi_paid",
    });
    expect(again._id.toString()).toBe(pending._id.toString());

    const page = await listCommerceEvents(db, testOrgId);
    expect(page.total).toBe(1);
    expect(page.events[0].actorUserId).toBe(superadminId.toString());
    expect(page.events[0].paymentStatus).toBe("paid");
  });

  it("keeps a later plan change when the subscription id is reused", async () => {
    await recordCommerceEvent(db, {
      organizationId: testOrgId,
      kind: "plan_change",
      source: "stripe",
      paymentStatus: "paid",
      creditsAdded: 10_000,
      planFrom: "free",
      planTo: "starter",
      idempotencyKey: "stripe:sub:sub_1:plan:starter:1",
      referenceId: "sub_1",
    });
    await recordCommerceEvent(db, {
      organizationId: testOrgId,
      kind: "plan_change",
      source: "stripe",
      paymentStatus: "not_charged",
      creditsAdded: 0,
      planFrom: "starter",
      planTo: "free",
      idempotencyKey: "stripe:sub-deleted:sub_1",
      referenceId: "sub_1",
      note: "Subscription cancelled",
    });

    const page = await listCommerceEvents(db, testOrgId);
    expect(page.total).toBe(2);
    expect(page.events.map((event) => event.planTo)).toEqual(["free", "starter"]);
  });
});

describe("GET /api/admin/billing/:orgId/commerce-events", () => {
  it("returns history for a superadmin and rejects other callers", async () => {
    await db.collection("users").insertOne({
      _id: superadminId,
      email: "ops@example.com",
      name: "Ops Admin",
      emailVerified: true,
      image: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await recordCommerceEvent(db, {
      organizationId: testOrgId,
      kind: "admin_grant",
      source: "admin",
      paymentStatus: "comped",
      creditsAdded: 500,
      actorUserId: superadminId,
      note: "Trial credits",
    });

    const { GET } = await import(
      "../../../pages/api/admin/billing/[orgId]/commerce-events.js"
    );
    const ok = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request(
        `http://localhost/api/admin/billing/${testOrgId}/commerce-events?limit=10`,
      ),
    } as unknown as import("astro").APIContext);

    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.total).toBe(1);
    expect(body.events[0].kind).toBe("admin_grant");
    expect(body.events[0].paymentStatus).toBe("comped");
    expect(body.events[0].creditsAdded).toBe(500);
    expect(body.events[0].actorEmail).toBe("ops@example.com");
    expect(body.events[0].note).toBe("Trial credits");

    superadminAllowed.value = false;
    const denied = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost/api/admin/billing/x/commerce-events"),
    } as unknown as import("astro").APIContext);
    expect(denied.status).toBe(403);
  });

  it("rejects an unknown kind filter", async () => {
    const { GET } = await import(
      "../../../pages/api/admin/billing/[orgId]/commerce-events.js"
    );
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request(
        "http://localhost/api/admin/billing/x/commerce-events?kind=nope",
      ),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(400);
  });
});
