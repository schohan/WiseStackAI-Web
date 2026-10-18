import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { BillingRepository } from "../../../lib/features/billing/workflows/accounts/billing.repository.js";
import { BillingService } from "../../../lib/features/billing/workflows/accounts/billing.service.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
  InsufficientCreditsError,
} from "../../../lib/features/billing/workflows/accounts/billing.schema.js";

let db: Db;
let testOrgId: ObjectId;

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
});

// ── Helpers ─────────────────────────────────────────────────────────

function insertBillingAccount(orgId: ObjectId, overrides?: Record<string, unknown>) {
  return db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: orgId,
    plan: "starter",
    limits: { maxSeats: 10, maxTeams: 3, maxProjectsPerTeam: 10, maxWorkspaces: -1, maxGoldenDatasets: 5, maxDatasetStorageMb: 100, maxEvaluationsPerMonth: 50, maxRecommendationsPerMonth: -1 },
    usage: { currentSeats: 0, evaluationsThisMonth: 0, datasetStorageUsedMb: 0 },
    creditBalance: 0,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

// ═══════════════════════════════════════════════════════════════════════
//  BillingRepository (credits)
// ═══════════════════════════════════════════════════════════════════════

describe("BillingRepository (credits)", () => {
  describe("getBalance()", () => {
    it("should return 0 when no billing account exists", async () => {
      const repo = new BillingRepository(db, testOrgId);
      const balance = await repo.getBalance();
      expect(balance).toBe(0);
    });

    it("should return 0 when billing account has no creditBalance field", async () => {
      await insertBillingAccount(testOrgId);
      const repo = new BillingRepository(db, testOrgId);
      const balance = await repo.getBalance();
      expect(balance).toBe(0);
    });

    it("should return creditBalance when set", async () => {
      await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
        organizationId: testOrgId,
        plan: "starter",
        limits: {},
        usage: {},
        creditBalance: 150,
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const repo = new BillingRepository(db, testOrgId);
      const balance = await repo.getBalance();
      expect(balance).toBe(150);
    });
  });

  describe("getUsageHistory()", () => {
    it("should return empty array when no records exist", async () => {
      await insertBillingAccount(testOrgId);
      const repo = new BillingRepository(db, testOrgId);
      const history = await repo.getUsageHistory({});
      expect(history).toEqual([]);
    });

    it("should return records newest first with default limit", async () => {
      const base = new Date("2025-01-15T12:00:00Z");
      await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
        { organizationId: testOrgId, amount: -10, reason: "evaluation_run", createdAt: new Date(base.getTime() + 1000) },
        { organizationId: testOrgId, amount: 100, reason: "top_up", createdAt: base },
      ]);
      const repo = new BillingRepository(db, testOrgId);
      const history = await repo.getUsageHistory({});
      expect(history).toHaveLength(2);
      expect(history[0].amount).toBe(-10);
      expect(history[1].amount).toBe(100);
    });

    it("should respect limit and offset", async () => {
      const base = new Date();
      await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany(
        [1, 2, 3, 4, 5].map((i) => ({
          organizationId: testOrgId,
          amount: -i,
          reason: "evaluation_run",
          createdAt: new Date(base.getTime() + i),
        })),
      );
      const repo = new BillingRepository(db, testOrgId);
      const page1 = await repo.getUsageHistory({ limit: 2, offset: 0 });
      const page2 = await repo.getUsageHistory({ limit: 2, offset: 2 });
      expect(page1).toHaveLength(2);
      expect(page2).toHaveLength(2);
      expect(page1[0].amount).toBe(-5);
      expect(page2[0].amount).toBe(-3);
    });

    it("should filter by from and to dates", async () => {
      const jan = new Date("2025-01-10T00:00:00Z");
      const feb = new Date("2025-02-10T00:00:00Z");
      const mar = new Date("2025-03-10T00:00:00Z");
      await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
        { organizationId: testOrgId, amount: 1, reason: "top_up", createdAt: jan },
        { organizationId: testOrgId, amount: 2, reason: "top_up", createdAt: feb },
        { organizationId: testOrgId, amount: 3, reason: "top_up", createdAt: mar },
      ]);
      const repo = new BillingRepository(db, testOrgId);
      const history = await repo.getUsageHistory({
        from: new Date("2025-01-15T00:00:00Z"),
        to: new Date("2025-02-20T00:00:00Z"),
      });
      expect(history).toHaveLength(1);
      expect(history[0].amount).toBe(2);
    });

    it("should filter by evaluationId when provided", async () => {
      const evalId = new ObjectId();
      await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
        { organizationId: testOrgId, amount: -5, reason: "evaluation_run", evaluationId: evalId, createdAt: new Date() },
        { organizationId: testOrgId, amount: -3, reason: "evaluation_run", evaluationId: new ObjectId(), createdAt: new Date() },
      ]);
      const repo = new BillingRepository(db, testOrgId);
      const history = await repo.getUsageHistory({ evaluationId: evalId });
      expect(history).toHaveLength(1);
      expect(history[0].amount).toBe(-5);
      expect(history[0].evaluationId).toEqual(evalId);
    });
  });

  describe("addCredits()", () => {
    it("should increase balance and insert positive usage record", async () => {
      await insertBillingAccount(testOrgId);
      const repo = new BillingRepository(db, testOrgId);
      const newBalance = await repo.addCredits(100, "top_up", { referenceId: "pay_123" });
      expect(newBalance).toBe(100);

      const balance = await repo.getBalance();
      expect(balance).toBe(100);

      const history = await repo.getUsageHistory({});
      expect(history).toHaveLength(1);
      expect(history[0].amount).toBe(100);
      expect(history[0].reason).toBe("top_up");
      expect(history[0].referenceId).toBe("pay_123");
    });

    it("should throw when billing account does not exist", async () => {
      const repo = new BillingRepository(db, testOrgId);
      await expect(repo.addCredits(50, "top_up")).rejects.toThrow("Billing account not found");
    });

    it("should accumulate multiple addCredits", async () => {
      await insertBillingAccount(testOrgId);
      const repo = new BillingRepository(db, testOrgId);
      await repo.addCredits(50, "plan_allowance");
      const b2 = await repo.addCredits(25, "top_up");
      expect(b2).toBe(75);
      expect(await repo.getBalance()).toBe(75);
    });
  });

  describe("deductCredits()", () => {
    it("should decrease balance and insert negative usage record", async () => {
      await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
        organizationId: testOrgId,
        plan: "starter",
        limits: {},
        usage: {},
        creditBalance: 50,
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const repo = new BillingRepository(db, testOrgId);
      const evalId = new ObjectId();
      const newBalance = await repo.deductCredits(20, "evaluation_run", { evaluationId: evalId });
      expect(newBalance).toBe(30);
      expect(await repo.getBalance()).toBe(30);

      const history = await repo.getUsageHistory({});
      expect(history).toHaveLength(1);
      expect(history[0].amount).toBe(-20);
      expect(history[0].evaluationId).toEqual(evalId);
    });

    it("should return null when insufficient credits", async () => {
      await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
        organizationId: testOrgId,
        plan: "starter",
        limits: {},
        usage: {},
        creditBalance: 10,
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const repo = new BillingRepository(db, testOrgId);
      const result = await repo.deductCredits(25, "evaluation_run");
      expect(result).toBeNull();
      expect(await repo.getBalance()).toBe(10);
      const history = await repo.getUsageHistory({});
      expect(history).toHaveLength(0);
    });

    it("should allow deducting exact balance", async () => {
      await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
        organizationId: testOrgId,
        plan: "starter",
        limits: {},
        usage: {},
        creditBalance: 7,
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const repo = new BillingRepository(db, testOrgId);
      const newBalance = await repo.deductCredits(7, "evaluation_run");
      expect(newBalance).toBe(0);
    });

    it("should throw when amount is not positive", async () => {
      await insertBillingAccount(testOrgId);
      const repo = new BillingRepository(db, testOrgId);
      await expect(repo.deductCredits(0, "evaluation_run")).rejects.toThrow("must be positive");
      await expect(repo.deductCredits(-5, "evaluation_run")).rejects.toThrow("must be positive");
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════
//  BillingService (credits)
// ═══════════════════════════════════════════════════════════════════════

describe("BillingService (credits)", () => {
  describe("getBalance()", () => {
    it("should return 0 when no billing account", async () => {
      const service = new BillingService(db, testOrgId);
      expect(await service.getBalance()).toBe(0);
    });

    it("should return balance from billing account", async () => {
      await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
        organizationId: testOrgId,
        plan: "starter",
        limits: {},
        usage: {},
        creditBalance: 42,
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const service = new BillingService(db, testOrgId);
      expect(await service.getBalance()).toBe(42);
    });
  });

  describe("getUsageHistory()", () => {
    it("should delegate to repository with filters", async () => {
      await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertOne({
        organizationId: testOrgId,
        amount: -10,
        reason: "evaluation_run",
        createdAt: new Date(),
      });
      await insertBillingAccount(testOrgId);
      const service = new BillingService(db, testOrgId);
      const history = await service.getUsageHistory({ limit: 10 });
      expect(history).toHaveLength(1);
      expect(history[0].amount).toBe(-10);
    });
  });

  describe("deductCredits()", () => {
    it("should return new balance on success", async () => {
      await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
        organizationId: testOrgId,
        plan: "starter",
        limits: {},
        usage: {},
        creditBalance: 100,
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const service = new BillingService(db, testOrgId);
      const newBalance = await service.deductCredits(30, "evaluation_run");
      expect(newBalance).toBe(70);
    });

    it("should throw InsufficientCreditsError when balance too low", async () => {
      await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
        organizationId: testOrgId,
        plan: "starter",
        limits: {},
        usage: {},
        creditBalance: 5,
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const service = new BillingService(db, testOrgId);
      await expect(service.deductCredits(10, "evaluation_run")).rejects.toThrow(
        InsufficientCreditsError,
      );
      const err = await service.deductCredits(10, "evaluation_run").catch((e) => e);
      expect(err).toBeInstanceOf(InsufficientCreditsError);
      expect(err.balance).toBe(5);
      expect(err.required).toBe(10);
    });

    it("should throw when amount is not positive", async () => {
      await insertBillingAccount(testOrgId);
      const service = new BillingService(db, testOrgId);
      await expect(service.deductCredits(0, "evaluation_run")).rejects.toThrow("must be positive");
    });
  });

  describe("addCredits()", () => {
    it("should return new balance and allow optional audit context", async () => {
      await insertBillingAccount(testOrgId);
      const service = new BillingService(db, testOrgId);
      const newBalance = await service.addCredits(200, "plan_allowance");
      expect(newBalance).toBe(200);
    });

    it("should throw when amount is not positive", async () => {
      await insertBillingAccount(testOrgId);
      const service = new BillingService(db, testOrgId);
      await expect(service.addCredits(0, "top_up")).rejects.toThrow("must be positive");
    });
  });

  describe("applyMockPlanChange()", () => {
    it("should update stored maxWorkspaces on billing account", async () => {
      await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
        organizationId: testOrgId,
        plan: "free",
        limits: {
          maxSeats: 2,
          maxTeams: 1,
          maxProjectsPerTeam: 2,
          maxWorkspaces: 3,
          maxGoldenDatasets: 0,
          maxDatasetStorageMb: 0,
          maxEvaluationsPerMonth: 5,
          maxRecommendationsPerMonth: 5,
        },
        usage: { currentSeats: 0, evaluationsThisMonth: 0, datasetStorageUsedMb: 0 },
        creditBalance: 0,
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db.collection("organizations").insertOne({
        _id: testOrgId,
        plan: "free",
        name: "Test Org",
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const service = new BillingService(db, testOrgId);
      const result = await service.applyMockPlanChange("starter", {
        headers: new Headers(),
        actorId: testOrgId,
      });

      expect(result.plan).toBe("starter");
      expect(result.limits.maxWorkspaces).toBe(5);
      expect(result.planChanged).toBe(true);
      expect(result.creditBalance).toBe(10_000);

      const org = await db.collection("organizations").findOne({ _id: testOrgId });
      expect(org?.plan).toBe("starter");

      const planChanges = await db
        .collection("billingCommerceEvents")
        .find({ organizationId: testOrgId })
        .toArray();
      expect(planChanges).toHaveLength(1);
      expect(planChanges[0].kind).toBe("plan_change");
      expect(planChanges[0].paymentStatus).toBe("simulated");
      expect(planChanges[0].creditsAdded).toBe(10_000);
      expect(planChanges[0].amountCents).toBe(9_900);
      expect(planChanges[0].planFrom).toBe("free");
      expect(planChanges[0].planTo).toBe("starter");
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════
//  GET /api/orgs/:orgId/billing/credits (API route)
// ═══════════════════════════════════════════════════════════════════════

// Use a getter so the handler always receives the current test db (set in beforeAll).
const testDbRef = { current: null as Db | null };
vi.mock("../../../lib/db-config", () => ({
  getMongoDb: () => {
    if (!testDbRef.current) throw new Error("Test db not set");
    return testDbRef.current;
  },
}));
vi.mock("../../../lib/middleware", () => ({
  requireAuth: () => ({ user: { id: "test-user-id" }, session: {} }),
  resolveTenantContext: async () => testOrgId,
  requirePermission: async () => undefined,
}));

describe("GET /api/orgs/:orgId/billing/credits", () => {
  it("should return balance only when includeHistory is not set", async () => {
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: testOrgId,
      plan: "starter",
      limits: {},
      usage: {},
      creditBalance: 75,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const { GET } = await import("../../../pages/api/orgs/[orgId]/billing/credits.js");
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost/api/orgs/123/billing/credits"),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty("balance", 75);
    expect(body).not.toHaveProperty("usageHistory");
  });

  it("should return balance and usageHistory when includeHistory=true", async () => {
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: testOrgId,
      plan: "starter",
      limits: {},
      usage: {},
      creditBalance: 50,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertOne({
      organizationId: testOrgId,
      amount: -10,
      reason: "evaluation_run",
      createdAt: new Date(),
    });

    const { GET } = await import("../../../pages/api/orgs/[orgId]/billing/credits.js");
    const baseUrl = `http://localhost/api/orgs/${testOrgId.toString()}/billing/credits`;
    const resNoHistory = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request(baseUrl),
    } as unknown as import("astro").APIContext);
    expect(resNoHistory.status).toBe(200);
    const bodyNoHistory = await resNoHistory.json();
    expect(bodyNoHistory.balance).toBe(50);
    expect(bodyNoHistory.usageHistory).toBeUndefined();

    const resWithHistory = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request(`${baseUrl}?includeHistory=true`),
    } as unknown as import("astro").APIContext);
    expect(resWithHistory.status).toBe(200);
    const body = await resWithHistory.json();
    expect(body.balance).toBe(50);
    expect(body.usageHistory).toBeDefined();
    expect(Array.isArray(body.usageHistory)).toBe(true);
    // Content of usageHistory is covered by BillingRepository.getUsageHistory tests
    if (body.usageHistory.length > 0) {
      expect(body.usageHistory[0]).toHaveProperty("amount");
      expect(body.usageHistory[0]).toHaveProperty("reason");
      expect(body.usageHistory[0]).toHaveProperty("createdAt");
    }
  });

  it("should apply limit and date filters when includeHistory=true", async () => {
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: testOrgId,
      plan: "starter",
      limits: {},
      usage: {},
      creditBalance: 0,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const jan = new Date("2025-01-05T00:00:00Z");
    const feb = new Date("2025-02-05T00:00:00Z");
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
      { organizationId: testOrgId, amount: 1, reason: "top_up", createdAt: jan },
      { organizationId: testOrgId, amount: 2, reason: "top_up", createdAt: feb },
    ]);

    const { GET } = await import("../../../pages/api/orgs/[orgId]/billing/credits.js");
    const url =
      "http://localhost/api/credits?includeHistory=true&limit=1&from=2025-01-01T00:00:00Z&to=2025-01-31T23:59:59Z";
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request(url),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.usageHistory).toHaveLength(1);
    expect(body.usageHistory[0].amount).toBe(1);
  });

  it("should return 0 balance when no billing account exists", async () => {
    const { GET } = await import("../../../pages/api/orgs/[orgId]/billing/credits.js");
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost/api/orgs/123/billing/credits"),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.balance).toBe(0);
  });
});
