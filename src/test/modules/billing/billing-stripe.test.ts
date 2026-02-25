/**
 * Tests for Task 4.3: Stripe integration — repository Stripe fields and webhook handling.
 * Stripe API (checkout/portal) is not called; we test updateStripeFields and handleStripeWebhookEvent.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { BillingRepository } from "../../../lib/modules/billing/billing.repository.js";
import { handleStripeWebhookEvent } from "../../../lib/modules/billing/stripe.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
} from "../../../lib/modules/billing/billing.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";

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
      maxProjectsPerTeam: 2,
      maxPresets: 3,
      maxGoldenDatasets: 0,
      maxDatasetStorageMb: 0,
      maxEvaluationsPerMonth: 0,
      maxRecommendationsPerMonth: 5,
    },
    usage: { currentSeats: 0, evaluationsThisMonth: 0, datasetStorageUsedMb: 0 },
    creditBalance: 0,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

function insertOrganization(orgId: ObjectId, plan: "free" | "team" | "platform" = "free") {
  return db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: orgId,
    name: "Test Org",
    slug: "test-org",
    ownerId: null,
    plan,
    settings: { defaultPresetConfig: {}, complianceRequirements: [], budgetThresholds: {} },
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
  it("should update plan and add plan allowance credits on subscription created", async () => {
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
    expect(account?.plan).toBe("team");
    expect(account?.stripeSubscriptionId).toBe("sub_new");
    expect(account?.creditBalance).toBe(50); // TIER_LIMITS.team.maxEvaluationsPerMonth

    const org = await db.collection(ORGANIZATIONS_COLLECTION).findOne({ _id: testOrgId });
    expect(org?.plan).toBe("team");

    const records = await db
      .collection(CREDIT_USAGE_RECORDS_COLLECTION)
      .find({ organizationId: testOrgId })
      .toArray();
    expect(records).toHaveLength(1);
    expect(records[0].amount).toBe(50);
    expect(records[0].reason).toBe("plan_allowance");
  });

  it("should revert to free and clear subscription on subscription deleted", async () => {
    await insertOrganization(testOrgId, "team");
    await insertBillingAccount(testOrgId, {
      stripeCustomerId: "cus_del",
      stripeSubscriptionId: "sub_to_delete",
      plan: "team",
      status: "active",
    });

    const event = {
      type: "customer.subscription.deleted",
      data: {
        object: { id: "sub_to_delete", customer: "cus_del", status: "canceled" },
      },
    } as unknown as import("stripe").Stripe.Event;

    await handleStripeWebhookEvent(event, db);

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
  });
});
