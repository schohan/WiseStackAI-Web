import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import {
  COST_GUARDRAIL_OVERRIDES_COLLECTION,
  COST_GUARDRAIL_POLICIES_COLLECTION,
} from "../../features/finops/workflows/portfolio/cost-guardrail.schema.js";

export const migration021FinopsPortfolioGuardrails: Migration = {
  name: "finops-portfolio-guardrails",
  version: 21,
  async up(db: Db): Promise<void> {
    const names = new Set(
      (await db.listCollections().toArray()).map((collection) => collection.name),
    );
    if (!names.has(COST_GUARDRAIL_POLICIES_COLLECTION)) {
      await db.createCollection(COST_GUARDRAIL_POLICIES_COLLECTION);
    }
    if (!names.has(COST_GUARDRAIL_OVERRIDES_COLLECTION)) {
      await db.createCollection(COST_GUARDRAIL_OVERRIDES_COLLECTION);
    }

    const policies = db.collection(COST_GUARDRAIL_POLICIES_COLLECTION);
    await policies.createIndex(
      { organizationId: 1 },
      {
        unique: true,
        partialFilterExpression: { scope: "organization" },
        name: "costGuardrails_org_scope",
      },
    );
    await policies.createIndex(
      { organizationId: 1, teamId: 1 },
      {
        unique: true,
        partialFilterExpression: { scope: "team" },
        name: "costGuardrails_team_scope",
      },
    );
    await policies.createIndex(
      { organizationId: 1, workspaceId: 1 },
      {
        unique: true,
        partialFilterExpression: { scope: "workspace" },
        name: "costGuardrails_workspace_scope",
      },
    );

    await db
      .collection(COST_GUARDRAIL_OVERRIDES_COLLECTION)
      .createIndex({ organizationId: 1, createdAt: -1 });
  },
};
