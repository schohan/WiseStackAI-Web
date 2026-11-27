import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  clearTestDb,
  setupTestDb,
  teardownTestDb,
} from "../../../../../test/helpers/mongodb.js";
import { CREDIT_USAGE_RECORDS_COLLECTION } from "../../../billing/workflows/accounts/billing.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../../../modules/organization/organization.schema.js";
import { EVALUATION_RESULTS_COLLECTION } from "../../../evaluations/workflows/runs/evaluation.schema.js";
import { PROVIDER_COST_RECORDS_COLLECTION } from "./provider-cost.schema.js";
import {
  backfillProviderCosts,
  ProviderCostService,
  recordProviderCosts,
} from "./provider-cost.service.js";

let db: Db;
const testDbRef = { current: null as Db | null };
const gate = { superadmin: null as Response | null };

vi.mock("../../../../db-config", () => ({
  getMongoDb: () => {
    if (!testDbRef.current) throw new Error("Test db not set");
    return testDbRef.current;
  },
}));

vi.mock("../../../../middleware", () => ({
  requireAuth: () => ({ user: { id: "6567a1b2c3d4e5f607182930" }, session: {} }),
  requireSuperadmin: async () => gate.superadmin ?? undefined,
}));

beforeAll(async () => {
  db = await setupTestDb();
  testDbRef.current = db;
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  gate.superadmin = null;
});

describe("provider cost", () => {
  it("sums two organizations on OpenRouter into one provider total", async () => {
    const acme = new ObjectId();
    const beta = new ObjectId();
    const now = new Date();
    await db.collection(ORGANIZATIONS_COLLECTION).insertMany([
      { _id: acme, name: "Acme" },
      { _id: beta, name: "Beta" },
    ]);
    await recordProviderCosts(db, [
      {
        sourceKey: "a",
        organizationId: acme,
        activityId: "eval-a",
        reason: "evaluation_run",
        billingProvider: "openrouter",
        displayName: "Alpha",
        providerCostUsd: 1.25,
        createdAt: now,
      },
      {
        sourceKey: "b",
        organizationId: beta,
        activityId: "match-b",
        reason: "model_matcher",
        billingProvider: "openrouter",
        displayName: "Beta model",
        providerCostUsd: 0.75,
        createdAt: now,
      },
      {
        sourceKey: "c",
        organizationId: acme,
        activityId: "direct",
        reason: "quick_prompt",
        billingProvider: "anthropic",
        displayName: "Claude",
        providerCostUsd: 2,
        createdAt: now,
      },
    ]);
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertOne({
      organizationId: acme,
      amount: 1.25,
      reason: "refund",
      spendReason: "evaluation_run",
      activityId: "eval-a",
      createdAt: now,
    });

    const summary = await new ProviderCostService(db).summarize({
      from: new Date(now.getTime() - 86_400_000),
      to: new Date(now.getTime() + 86_400_000),
    });
    const openrouter = summary.providers.find((row) => row.billingProvider === "openrouter");
    expect(openrouter?.providerCostUsd).toBe(2);
    expect(openrouter?.organizations.map((org) => org.name).sort()).toEqual(["Acme", "Beta"]);
    expect(openrouter?.activities.map((row) => row.reason).sort()).toEqual([
      "evaluation_run",
      "model_matcher",
    ]);
    expect(summary.providers.find((row) => row.billingProvider === "anthropic")?.providerCostUsd).toBe(2);
    expect(await db.collection(PROVIDER_COST_RECORDS_COLLECTION).countDocuments()).toBe(3);
  });

  it("replaces a repeated ingest instead of adding a second bill", async () => {
    const orgId = new ObjectId();
    const now = new Date();
    const write = {
      sourceKey: "evaluation:1:model:0:0",
      organizationId: orgId,
      activityId: "1",
      reason: "evaluation_run" as const,
      billingProvider: "openrouter",
      displayName: "Alpha",
      createdAt: now,
    };
    await recordProviderCosts(db, [{ ...write, providerCostUsd: 0.1 }]);
    await recordProviderCosts(db, [{ ...write, providerCostUsd: 0.4 }]);
    const summary = await new ProviderCostService(db).summarize({
      from: new Date(now.getTime() - 86_400_000),
      to: new Date(now.getTime() + 86_400_000),
    });
    expect(summary.providers[0]?.providerCostUsd).toBe(0.4);
    expect(await db.collection(PROVIDER_COST_RECORDS_COLLECTION).countDocuments()).toBe(1);
  });

  it("backfills stored evaluation provider dollars as unknown when no route was saved", async () => {
    const orgId = new ObjectId();
    const evaluationId = new ObjectId();
    const modelId = new ObjectId();
    await db.collection(EVALUATION_RESULTS_COLLECTION).insertOne({
      evaluationId,
      organizationId: orgId,
      modelId,
      sampleIndex: 0,
      runIndex: 0,
      metadata: { providerCostUsd: 0.55, servedModel: "alpha" },
      createdAt: new Date(),
    });
    const result = await backfillProviderCosts(db);
    expect(result.upserted).toBe(1);
    const row = await db.collection(PROVIDER_COST_RECORDS_COLLECTION).findOne({});
    expect(row?.billingProvider).toBe("unknown");
    expect(row?.providerCostUsd).toBe(0.55);
    expect(row?.displayName).toBe("alpha");
    await backfillProviderCosts(db);
    expect(await db.collection(PROVIDER_COST_RECORDS_COLLECTION).countDocuments()).toBe(1);
  });

  it("rejects a non-superadmin on the provider route", async () => {
    gate.superadmin = new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    const { GET } = await import("../../../../../pages/api/admin/spend/providers.js");
    const res = await GET({
      request: new Request("http://localhost/api/admin/spend/providers"),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(403);
  });
});
