import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { BillingService } from "../../../lib/features/billing/workflows/accounts/billing.service.js";
import { BILLING_ACCOUNTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { FREE_SEED_CREDITS } from "../../../lib/features/billing/workflows/accounts/plan-config.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";

let db: Db;
let testOrgId: ObjectId;
const actorId = new ObjectId();

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  testOrgId = new ObjectId();
  await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: testOrgId,
    name: "Default",
    slug: "default",
    plan: "free",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
});

function service() {
  return new BillingService(db, testOrgId);
}

const ctx = {
  headers: new Headers(),
  actorId,
};

describe("BillingService.ensureBillingAccount", () => {
  it("creates a billing account from the organization plan", async () => {
    const account = await service().ensureBillingAccount(ctx);

    expect(account.organizationId.toString()).toBe(testOrgId.toString());
    expect(account.plan).toBe("free");
    expect(account.creditBalance).toBe(FREE_SEED_CREDITS);

    const stored = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: testOrgId });
    expect(stored).not.toBeNull();
  });

  it("returns the existing account without creating another", async () => {
    const first = await service().ensureBillingAccount(ctx);
    const second = await service().ensureBillingAccount(ctx);

    expect(second._id.toString()).toBe(first._id.toString());
    const count = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .countDocuments({ organizationId: testOrgId });
    expect(count).toBe(1);
  });
});

describe("BillingService.changePlan without an account", () => {
  it("creates the billing account on the requested plan", async () => {
    const account = await service().changePlan("starter", ctx);

    expect(account.plan).toBe("starter");
    const org = await db
      .collection(ORGANIZATIONS_COLLECTION)
      .findOne({ _id: testOrgId });
    expect(org?.plan).toBe("starter");
  });
});
