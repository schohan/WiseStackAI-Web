/**
 * Stripe ids on the billing account, and the plans and packs on offer. Webhooks, checkout and plan
 * changes are in stripe-payments.test.ts.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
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
  getPriceIdForPlan,
  getCreditPacks,
  getCreditPackById,
  getDriftAddOnPriceId,
  isDriftAddOnAvailable,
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

    it("should set drift add-on fields (Task 4.6)", async () => {
      await insertBillingAccount(testOrgId);
      const repo = new BillingRepository(db, testOrgId);
      const updated = await repo.updateStripeFields({
        driftTrackingEnabled: true,
        driftAddOnSubscriptionItemId: "si_drift_123",
        driftAddOnCancelAtPeriodEnd: false,
      });
      expect(updated?.driftTrackingEnabled).toBe(true);
      expect(updated?.driftAddOnSubscriptionItemId).toBe("si_drift_123");
      expect(updated?.driftAddOnCancelAtPeriodEnd).toBe(false);
    });

    it("should clear drift add-on item id when set to null", async () => {
      await insertBillingAccount(testOrgId, {
        driftAddOnSubscriptionItemId: "si_old",
      });
      const repo = new BillingRepository(db, testOrgId);
      const updated = await repo.updateStripeFields({
        driftAddOnSubscriptionItemId: null,
      });
      expect(updated?.driftAddOnSubscriptionItemId ?? undefined).toBeUndefined();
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

// ── Task 4.4: Plan selection and upgrade helpers ─────────────────────

describe("getAvailablePlans() / isUpgrade() / getPriceIdForPlan()", () => {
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

  it("getPriceIdForPlan should return env value when set", () => {
    const prev = process.env.STRIPE_PRICE_TEAM_MONTHLY;
    process.env.STRIPE_PRICE_TEAM_MONTHLY = "price_team_env";
    expect(getPriceIdForPlan("starter")).toBe("price_team_env");
    if (prev !== undefined) process.env.STRIPE_PRICE_TEAM_MONTHLY = prev;
    else delete process.env.STRIPE_PRICE_TEAM_MONTHLY;
  });

  it("getPriceIdForPlan should return undefined for free and enterprise", () => {
    expect(getPriceIdForPlan("free")).toBeUndefined();
    expect(getPriceIdForPlan("enterprise")).toBeUndefined();
  });
});

// ── Task 4.5: Credit packs (one-time top-up) ─────────────────────────────

describe("getCreditPacks() / getCreditPackById()", () => {
  const envKeys = [
    "STRIPE_PRICE_CREDITS_20K",
    "STRIPE_PRICE_CREDITS_120K",
    "STRIPE_PRICE_CREDITS_300K",
  ] as const;

  afterEach(() => {
    envKeys.forEach((k) => delete process.env[k]);
  });

  it("should return only packs with configured price IDs", () => {
    process.env.STRIPE_PRICE_CREDITS_20K = "price_credits_20k";
    process.env.STRIPE_PRICE_CREDITS_120K = "price_credits_120k";
    const packs = getCreditPacks();
    expect(packs).toHaveLength(2);
    expect(packs.map((p) => p.id)).toEqual(["20k", "120k"]);
    expect(packs[0].credits).toBe(20_000);
  });

  it("should return empty array when no credit prices configured", () => {
    expect(getCreditPacks()).toHaveLength(0);
  });

  it("getCreditPackById should return pack when configured", () => {
    process.env.STRIPE_PRICE_CREDITS_120K = "price_120k";
    const pack = getCreditPackById("120k");
    expect(pack?.credits).toBe(120_000);
    expect(pack?.priceId).toBe("price_120k");
  });

  it("getCreditPackById should return undefined for unknown or unconfigured pack", () => {
    expect(getCreditPackById("999")).toBeUndefined();
    expect(getCreditPackById("120k")).toBeUndefined();
    process.env.STRIPE_PRICE_CREDITS_20K = "price_20k";
    expect(getCreditPackById("120k")).toBeUndefined();
    expect(getCreditPackById("20k")).toBeDefined();
  });
});

// ── Task 4.6: Drift add-on ─────────────────────────────────────────────

describe("getDriftAddOnPriceId() / isDriftAddOnAvailable()", () => {
  const envKey = "STRIPE_PRICE_DRIFT_ADDON_MONTHLY";

  afterEach(() => {
    delete process.env[envKey];
  });

  it("should return price id when configured", () => {
    process.env[envKey] = "price_drift_monthly";
    expect(getDriftAddOnPriceId()).toBe("price_drift_monthly");
    expect(isDriftAddOnAvailable()).toBe(true);
  });

  it("should return undefined and false when not configured", () => {
    expect(getDriftAddOnPriceId()).toBeUndefined();
    expect(isDriftAddOnAvailable()).toBe(false);
  });
});
