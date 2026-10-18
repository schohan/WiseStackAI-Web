import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
  getTestDb,
} from "../../helpers/mongodb.js";
import { getDriftAccess } from "../../../lib/features/drift/workflows/watch/drift-access.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";
import { BILLING_ACCOUNTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/billing.schema.js";

describe("getDriftAccess", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  async function seed(plan: string, creditBalance: number, featureFlag = false) {
    await clearTestDb();
    const db = getTestDb();
    const orgId = new ObjectId();
    await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
      _id: orgId,
      plan,
      featureFlags: { enableDriftMonitoring: featureFlag },
    });
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: orgId,
      plan,
      creditBalance,
      driftTrackingEnabled: false,
    });
    return { db, orgId };
  }

  it("blocks the free plan even when credits remain and the flag is on", async () => {
    const { db, orgId } = await seed("free", 1_000, true);
    const access = await getDriftAccess(db, orgId);
    expect(access.featureEnabled).toBe(false);
    expect(access.canConfigureWatch).toBe(false);
  });

  it("allows a paid plan with credits even when the stored flag is off", async () => {
    const { db, orgId } = await seed("starter", 50, false);
    const access = await getDriftAccess(db, orgId);
    expect(access.featureEnabled).toBe(true);
    expect(access.creditsSufficient).toBe(true);
    expect(access.canConfigureWatch).toBe(true);
    expect(access.plan).toBe("starter");
  });

  it("blocks a paid plan when the credit balance cannot cover one monitor", async () => {
    const { db, orgId } = await seed("growth", 0, true);
    const access = await getDriftAccess(db, orgId);
    expect(access.featureEnabled).toBe(true);
    expect(access.creditsSufficient).toBe(false);
    expect(access.canConfigureWatch).toBe(false);
  });

  it("treats a legacy team plan as a paid plan", async () => {
    const { db, orgId } = await seed("team", 10, false);
    const access = await getDriftAccess(db, orgId);
    expect(access.plan).toBe("starter");
    expect(access.canConfigureWatch).toBe(true);
  });
});
