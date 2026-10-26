import type { Db } from "mongodb";
import { CREDIT_USAGE_RECORDS_COLLECTION } from "../../features/billing/workflows/accounts/billing.schema.js";
import type { Migration } from "../migration-runner.js";

export const migration029CreditSpendIndexes: Migration = {
  name: "credit-spend-indexes",
  version: 29,
  async up(db: Db): Promise<void> {
    const col = db.collection(CREDIT_USAGE_RECORDS_COLLECTION);
    await col.createIndex(
      { organizationId: 1, teamId: 1, createdAt: -1 },
      { name: "creditUsage_org_team_created" },
    );
    await col.createIndex(
      { organizationId: 1, projectId: 1, createdAt: -1 },
      { name: "creditUsage_org_project_created" },
    );
    await col.createIndex(
      { organizationId: 1, workspaceId: 1, createdAt: -1 },
      { name: "creditUsage_org_workspace_created" },
    );
    await col.createIndex(
      { organizationId: 1, reason: 1, createdAt: -1 },
      { name: "creditUsage_org_reason_created" },
    );
    await col.createIndex(
      { organizationId: 1, activityId: 1 },
      { name: "creditUsage_org_activity" },
    );
    console.log("[029] Ensured credit spend indexes");
  },
};
