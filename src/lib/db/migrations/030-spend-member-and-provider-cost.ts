import type { Db } from "mongodb";
import { CREDIT_USAGE_RECORDS_COLLECTION } from "../../features/billing/workflows/accounts/billing.schema.js";
import { PROVIDER_COST_RECORDS_COLLECTION } from "../../features/spend/workflows/provider-cost/provider-cost.schema.js";
import { backfillProviderCosts } from "../../features/spend/workflows/provider-cost/provider-cost.service.js";
import type { Migration } from "../migration-runner.js";

export const migration030SpendMemberAndProviderCost: Migration = {
  name: "spend-member-and-provider-cost",
  version: 30,
  async up(db: Db): Promise<void> {
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).createIndex(
      { organizationId: 1, createdBy: 1, createdAt: -1 },
      { name: "creditUsage_org_actor_created" },
    );
    const costs = db.collection(PROVIDER_COST_RECORDS_COLLECTION);
    await costs.createIndex({ sourceKey: 1 }, { unique: true, name: "providerCost_source" });
    await costs.createIndex(
      { billingProvider: 1, createdAt: -1 },
      { name: "providerCost_provider_created" },
    );
    await costs.createIndex(
      { organizationId: 1, createdAt: -1 },
      { name: "providerCost_org_created" },
    );
    const result = await backfillProviderCosts(db);
    console.log(
      `[030] Ensured spend indexes and backfilled provider costs (${result.upserted} rows)`,
    );
  },
};
