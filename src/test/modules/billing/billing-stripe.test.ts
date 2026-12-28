/**
 * Stripe ids on the billing account, and the plans on offer. Webhooks, checkout and plan
 * changes are in stripe-payments.test.ts.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { BillingRepository } from "../../../lib/features/billing/workflows/accounts/billing.repository.js";
import {
  getAvailablePlans,
  isUpgrade,
} from "../../../lib/features/billing/workflows/accounts/stripe.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
} from "../../../lib/features/billing/workflows/accounts/billing.schema.js";

let db: Db;
let testOrgId: ObjectId;

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  testOrgId = new ObjectId();
});

function insertBillingAccount(
  orgId: ObjectId,
  overrides?: Record<string, unknown>,
) {
  return db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: orgId,
    plan: "free",
    limits: {
      maxSeats: 2,
      maxTeams: 1,
      maxProjects: 3,
      maxGoldenDatasets: 0,
      maxDatasetStorageMb: 0,
      maxBenchmarksPerMonth: 0,
      maxRecommendationsPerMonth: 5,
    },
    usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
    creditBalance: 0,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

// ── BillingRepository Stripe fields ───────────────────────────────────

describe("BillingRepository (Stripe fields)", () => {
  describe("updateStripeFields()", () => {
    it("should set stripeCustomerId and stripeSubscriptionId", async () => {
      await insertBillingAccount(testOrgId);
      const repo = new BillingRepository(db, testOrgId);
      const updated = await repo.updateStripeFields({
        stripeCustomerId: "cus_xxx",
        stripeSubscriptionId: "sub_yyy",
        currentPeriodEndsAt: new Date("2025-12-31"),
      });
      expect(updated).not.toBeNull();
      expect(updated?.stripeCustomerId).toBe("cus_xxx");
      expect(updated?.stripeSubscriptionId).toBe("sub_yyy");
      expect(updated?.currentPeriodEndsAt).toEqual(new Date("2025-12-31"));
    });

    it("should set status to past_due", async () => {
      await insertBillingAccount(testOrgId);
      const repo = new BillingRepository(db, testOrgId);
      const updated = await repo.updateStripeFields({ status: "past_due" });
      expect(updated?.status).toBe("past_due");
    });

    it("should clear stripeSubscriptionId when set to null", async () => {
      await insertBillingAccount(testOrgId, { stripeSubscriptionId: "sub_old" });
      const repo = new BillingRepository(db, testOrgId);
      const updated = await repo.updateStripeFields({ stripeSubscriptionId: null });
      expect(updated?.stripeSubscriptionId ?? undefined).toBeUndefined();
    });

    it("should set cancelAtPeriodEnd", async () => {
      await insertBillingAccount(testOrgId, { stripeSubscriptionId: "sub_1" });
      const repo = new BillingRepository(db, testOrgId);
      const updated = await repo.updateStripeFields({ cancelAtPeriodEnd: true });
      expect(updated?.cancelAtPeriodEnd).toBe(true);
    });
  });

  describe("findByStripeCustomerId()", () => {
    it("should return billing account when customer id matches", async () => {
      await insertBillingAccount(testOrgId, { stripeCustomerId: "cus_abc" });
      const found = await BillingRepository.findByStripeCustomerId(db, "cus_abc");
      expect(found).not.toBeNull();
      expect(found?.organizationId.equals(testOrgId)).toBe(true);
    });

    it("should return null when no account has that customer id", async () => {
      await insertBillingAccount(testOrgId);
      const found = await BillingRepository.findByStripeCustomerId(db, "cus_none");
      expect(found).toBeNull();
    });
  });

  describe("findByStripeSubscriptionId()", () => {
    it("should return billing account when subscription id matches", async () => {
      await insertBillingAccount(testOrgId, { stripeSubscriptionId: "sub_xyz" });
      const found = await BillingRepository.findByStripeSubscriptionId(db, "sub_xyz");
      expect(found).not.toBeNull();
      expect(found?.organizationId.equals(testOrgId)).toBe(true);
    });

    it("should return null when no account has that subscription id", async () => {
      await insertBillingAccount(testOrgId);
      const found = await BillingRepository.findByStripeSubscriptionId(db, "sub_none");
      expect(found).toBeNull();
    });
  });
});

// ── Plan selection and upgrade helpers ─────────────────────

describe("getAvailablePlans() / isUpgrade()", () => {
  it("should return four plans with free first and enterprise contactSales", () => {
    const plans = getAvailablePlans();
    expect(plans).toHaveLength(4);
    expect(plans[0].plan).toBe("free");
    expect(plans[3].plan).toBe("enterprise");
    expect(plans[3].contactSales).toBe(true);
  });

  it("isUpgrade should return true only when new plan is higher", () => {
    expect(isUpgrade("free", "starter")).toBe(true);
    expect(isUpgrade("free", "growth")).toBe(true);
    expect(isUpgrade("starter", "growth")).toBe(true);
    expect(isUpgrade("growth", "enterprise")).toBe(true);
    expect(isUpgrade("free", "free")).toBe(false);
    expect(isUpgrade("starter", "free")).toBe(false);
    expect(isUpgrade("growth", "starter")).toBe(false);
  });
});
