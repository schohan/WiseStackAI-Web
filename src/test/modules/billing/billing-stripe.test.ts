/**
 * Tests for Task 4.3: Stripe integration — repository Stripe fields and webhook handling.
 * Stripe API (checkout/portal) is not called; we test updateStripeFields and handleStripeWebhookEvent.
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
  handleStripeWebhookEvent,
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
  CREDIT_USAGE_RECORDS_COLLECTION,
} from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";
import { asyncLocalStorage, withRequestContext } from "../../../lib/request-context.js";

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

function insertOrganization(orgId: ObjectId, plan: "free" | "starter" | "growth" = "free") {
  return db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: orgId,
    name: "Test Org",
    slug: "test-org",
    ownerId: null,
    plan,
    settings: { defaultProjectConfig: {}, complianceRequirements: [], budgetThresholds: {} },
    featureFlags: {},
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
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

// ── Webhook handler (no signature verification in tests) ─────────────────

describe("handleStripeWebhookEvent()", () => {
  it("should grant plan credits and record a plan change when a subscription starts", async () => {
    const prev = process.env.STRIPE_PRICE_TEAM_MONTHLY;
    process.env.STRIPE_PRICE_TEAM_MONTHLY = "price_team_monthly";

    await insertOrganization(testOrgId, "free");
    await insertBillingAccount(testOrgId, {
      stripeCustomerId: "cus_sub",
      plan: "free",
      creditBalance: 0,
    });

    const event = {
      type: "customer.subscription.created",
      data: {
        object: {
          id: "sub_new",
          customer: "cus_sub",
          status: "active",
          current_period_end: Math.floor(new Date("2025-12-31").getTime() / 1000),
          items: {
            data: [{ price: { id: "price_team_monthly" } }],
          },
        },
      },
    } as unknown as import("stripe").Stripe.Event;

    await handleStripeWebhookEvent(event, db);

    if (prev !== undefined) process.env.STRIPE_PRICE_TEAM_MONTHLY = prev;
    else delete process.env.STRIPE_PRICE_TEAM_MONTHLY;

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(account?.plan).toBe("starter");
    expect(account?.stripeSubscriptionId).toBe("sub_new");
    expect(account?.creditBalance).toBe(10_000);

    const org = await db.collection(ORGANIZATIONS_COLLECTION).findOne({ _id: testOrgId });
    expect(org?.plan).toBe("starter");

    const records = await db
      .collection(CREDIT_USAGE_RECORDS_COLLECTION)
      .find({ organizationId: testOrgId })
      .toArray();
    expect(records).toHaveLength(1);
    expect(records[0].reason).toBe("monthly_allowance");
    expect(records[0].amount).toBe(10_000);

    const planChanges = await db
      .collection("billingCommerceEvents")
      .find({ organizationId: testOrgId })
      .toArray();
    expect(planChanges).toHaveLength(1);
    expect(planChanges[0].kind).toBe("plan_change");
    expect(planChanges[0].paymentStatus).toBe("paid");
    expect(planChanges[0].planFrom).toBe("free");
    expect(planChanges[0].planTo).toBe("starter");
    expect(planChanges[0].creditsAdded).toBe(10_000);
  });

  it("should revert to free and clear subscription on subscription deleted", async () => {
    await insertOrganization(testOrgId, "starter");
    await insertBillingAccount(testOrgId, {
      stripeCustomerId: "cus_del",
      stripeSubscriptionId: "sub_to_delete",
      plan: "starter",
      status: "active",
    });

    const event = {
      type: "customer.subscription.deleted",
      data: {
        object: { id: "sub_to_delete", customer: "cus_del", status: "canceled" },
      },
    } as unknown as import("stripe").Stripe.Event;

    // Stripe calls without an organization; the log lines get it from the subscription.
    const loggedOrg = await withRequestContext(async () => {
      await handleStripeWebhookEvent(event, db);
      return asyncLocalStorage.getStore()?.orgId;
    });
    expect(loggedOrg).toBe(testOrgId.toString());

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(account?.plan).toBe("free");
    expect(account?.stripeSubscriptionId ?? undefined).toBeUndefined();
    expect(account?.status).toBe("cancelled");

    const org = await db.collection(ORGANIZATIONS_COLLECTION).findOne({ _id: testOrgId });
    expect(org?.plan).toBe("free");
  });

  it("should set status to past_due on invoice.payment_failed", async () => {
    await insertBillingAccount(testOrgId, {
      stripeCustomerId: "cus_fail",
      status: "active",
    });

    const event = {
      type: "invoice.payment_failed",
      data: {
        object: { id: "in_xxx", customer: "cus_fail" },
      },
    } as unknown as import("stripe").Stripe.Event;

    await handleStripeWebhookEvent(event, db);

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(account?.status).toBe("past_due");

    const failures = await db
      .collection("billingCommerceEvents")
      .find({ organizationId: testOrgId, kind: "payment_failed" })
      .toArray();
    expect(failures).toHaveLength(1);
    expect(failures[0].paymentStatus).toBe("failed");
  });

  it("should add credits on checkout.session.completed for one-time payment", async () => {
    await insertOrganization(testOrgId);
    await insertBillingAccount(testOrgId, { creditBalance: 10 });

    const event = {
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_xxx",
          mode: "payment",
          payment_status: "paid",
          payment_intent: "pi_yyy",
          metadata: { organizationId: testOrgId.toString(), creditsAmount: "100" },
        },
      },
    } as unknown as import("stripe").Stripe.Event;

    await handleStripeWebhookEvent(event, db);

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(account?.creditBalance).toBe(110);

    const records = await db
      .collection(CREDIT_USAGE_RECORDS_COLLECTION)
      .find({ organizationId: testOrgId })
      .toArray();
    expect(records).toHaveLength(1);
    expect(records[0].amount).toBe(100);
    expect(records[0].reason).toBe("top_up");

    const purchases = await db
      .collection("billingCommerceEvents")
      .find({ organizationId: testOrgId })
      .toArray();
    expect(purchases).toHaveLength(1);
    expect(purchases[0].kind).toBe("credit_purchase");
    expect(purchases[0].paymentStatus).toBe("paid");
    expect(purchases[0].creditsAdded).toBe(100);
    expect(purchases[0].referenceId).toBe("pi_yyy");
  });

  it("should set cancelAtPeriodEnd on subscription.updated", async () => {
    const prev = process.env.STRIPE_PRICE_TEAM_MONTHLY;
    process.env.STRIPE_PRICE_TEAM_MONTHLY = "price_team_monthly";

    await insertOrganization(testOrgId, "starter");
    await insertBillingAccount(testOrgId, {
      stripeCustomerId: "cus_cancel",
      stripeSubscriptionId: "sub_cancel",
      plan: "starter",
      status: "active",
    });

    const event = {
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_cancel",
          customer: "cus_cancel",
          status: "active",
          current_period_end: Math.floor(new Date("2025-12-31").getTime() / 1000),
          cancel_at_period_end: true,
          items: {
            data: [{ price: { id: "price_team_monthly" } }],
          },
        },
      },
    } as unknown as import("stripe").Stripe.Event;

    await handleStripeWebhookEvent(event, db);

    if (prev !== undefined) process.env.STRIPE_PRICE_TEAM_MONTHLY = prev;
    else delete process.env.STRIPE_PRICE_TEAM_MONTHLY;

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(account?.cancelAtPeriodEnd).toBe(true);
  });

  it("should enable drift for growth plan subscriptions (credit-metered)", async () => {
    const prevGrowth = process.env.STRIPE_PRICE_PLATFORM_MONTHLY;
    process.env.STRIPE_PRICE_PLATFORM_MONTHLY = "price_growth_monthly";

    await insertOrganization(testOrgId, "growth");
    await insertBillingAccount(testOrgId, {
      stripeCustomerId: "cus_drift",
      stripeSubscriptionId: "sub_drift",
      plan: "growth",
      status: "active",
    });

    const event = {
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_drift",
          customer: "cus_drift",
          status: "active",
          current_period_end: Math.floor(new Date("2025-12-31").getTime() / 1000),
          items: {
            data: [{ id: "si_plan", price: { id: "price_growth_monthly" } }],
          },
        },
      },
    } as unknown as import("stripe").Stripe.Event;

    await handleStripeWebhookEvent(event, db);

    if (prevGrowth !== undefined) process.env.STRIPE_PRICE_PLATFORM_MONTHLY = prevGrowth;
    else delete process.env.STRIPE_PRICE_PLATFORM_MONTHLY;

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(account?.driftTrackingEnabled).toBe(true);
    expect(account?.driftAddOnSubscriptionItemId ?? undefined).toBeUndefined();
  });

  it("should enable drift for starter plan subscriptions (credit-metered)", async () => {
    const prevTeam = process.env.STRIPE_PRICE_TEAM_MONTHLY;
    process.env.STRIPE_PRICE_TEAM_MONTHLY = "price_team_monthly";

    await insertOrganization(testOrgId, "starter");
    await insertBillingAccount(testOrgId, {
      stripeCustomerId: "cus_nodrift",
      stripeSubscriptionId: "sub_nodrift",
      plan: "starter",
      status: "active",
    });

    const event = {
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_nodrift",
          customer: "cus_nodrift",
          status: "active",
          current_period_end: Math.floor(new Date("2025-12-31").getTime() / 1000),
          items: {
            data: [{ id: "si_plan", price: { id: "price_team_monthly" } }],
          },
        },
      },
    } as unknown as import("stripe").Stripe.Event;

    await handleStripeWebhookEvent(event, db);

    if (prevTeam !== undefined) process.env.STRIPE_PRICE_TEAM_MONTHLY = prevTeam;
    else delete process.env.STRIPE_PRICE_TEAM_MONTHLY;

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(account?.driftTrackingEnabled).toBe(true);
  });

  it("should clear drift add-on fields on subscription.deleted (Task 4.6)", async () => {
    await insertOrganization(testOrgId, "starter");
    await insertBillingAccount(testOrgId, {
      stripeCustomerId: "cus_gone",
      stripeSubscriptionId: "sub_gone",
      plan: "starter",
      status: "active",
      driftTrackingEnabled: true,
      driftAddOnSubscriptionItemId: "si_drift",
    });

    const event = {
      type: "customer.subscription.deleted",
      data: {
        object: { id: "sub_gone", customer: "cus_gone", status: "canceled" },
      },
    } as unknown as import("stripe").Stripe.Event;

    await handleStripeWebhookEvent(event, db);

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(account?.driftTrackingEnabled).toBe(false);
    expect(account?.driftAddOnSubscriptionItemId ?? undefined).toBeUndefined();
    expect(account?.driftAddOnCancelAtPeriodEnd).toBe(false);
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
