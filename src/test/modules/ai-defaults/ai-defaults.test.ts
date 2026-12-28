import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb";

const publish = vi.fn();
vi.mock("../../../lib/modules/notification/notification.service", () => ({
  NotificationService: class {
    publish = publish;
  },
}));

const {
  assertGenerationAffordable,
  generationAllowance,
  getGenerationLimits,
  setGenerationLimits,
  warnIfNearBudget,
} = await import("../../../lib/modules/ai-defaults/ai-defaults");

let db: Db;
const orgId = new ObjectId();
const ctx = { headers: new Headers(), actorId: new ObjectId() };

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  publish.mockClear();
  await db.collection("billingAccounts").insertOne({ organizationId: orgId, creditBalance: 1000 });
});

async function spend(amount: number, createdAt = new Date()) {
  await db.collection("creditUsageRecords").insertOne({ organizationId: orgId, amount: -amount, reason: "golden_synthesis", createdAt });
}

describe("AI defaults", () => {
  it("starts with a 200-credit cap per generation, no budget, and not yet saved", async () => {
    expect(await getGenerationLimits(db, orgId)).toEqual({ maxCreditsPerGeneration: 200, monthlyGenerationBudget: null, saved: false });
    await setGenerationLimits(db, orgId, {}, ctx);
    expect((await getGenerationLimits(db, orgId)).saved).toBe(true);
  });

  it("refuses generation past the monthly budget, counting only this month", async () => {
    await setGenerationLimits(db, orgId, { monthlyGenerationBudget: 100 }, ctx);
    await spend(500, new Date(Date.UTC(2000, 0, 15)));
    await spend(90);
    await expect(assertGenerationAffordable(db, orgId, 10, {})).resolves.toBeUndefined();
    await expect(assertGenerationAffordable(db, orgId, 11, {})).rejects.toThrow(/90 of this month's 100-credit/);
    expect(await generationAllowance(db, orgId, {})).toEqual({ balance: 1000, left: 1000, available: 10 });
  });

  it("rejects limits that are not whole positive numbers", async () => {
    await expect(setGenerationLimits(db, orgId, { maxCreditsPerGeneration: 0 }, ctx)).rejects.toThrow(/whole number/);
    await expect(setGenerationLimits(db, orgId, { monthlyGenerationBudget: 2.5 }, ctx)).rejects.toThrow(/whole number/);
  });

  it("warns org admins once a month at 80% of the budget", async () => {
    await setGenerationLimits(db, orgId, { monthlyGenerationBudget: 100 }, ctx);
    await spend(79);
    await warnIfNearBudget(db, orgId);
    expect(publish).not.toHaveBeenCalled();
    await spend(1);
    await warnIfNearBudget(db, orgId);
    await warnIfNearBudget(db, orgId);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish.mock.calls[0]![0]).toMatchObject({ eventType: "credits.generation_budget_warning", severity: "warning" });
  });
});
