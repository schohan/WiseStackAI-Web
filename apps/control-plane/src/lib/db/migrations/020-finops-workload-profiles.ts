import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { WORKLOAD_PROFILES_COLLECTION } from "../../features/finops/workflows/portfolio/cost-projection.schema.js";

export const migration020FinopsWorkloadProfiles: Migration = {
  name: "finops-workload-profiles",
  version: 20,
  async up(db: Db): Promise<void> {
    const names = (await db.listCollections().toArray()).map((c) => c.name);
    if (!names.includes(WORKLOAD_PROFILES_COLLECTION)) {
      await db.createCollection(WORKLOAD_PROFILES_COLLECTION);
    }
    const profiles = db.collection(WORKLOAD_PROFILES_COLLECTION);
    await profiles.createIndex(
      { organizationId: 1 },
      {
        unique: true,
        partialFilterExpression: { scope: "organization" },
        name: "workloadProfiles_org_scope",
      },
    );
    await profiles.createIndex(
      { organizationId: 1, teamId: 1 },
      {
        unique: true,
        partialFilterExpression: { scope: "team" },
        name: "workloadProfiles_team_scope",
      },
    );
    await profiles.createIndex(
      { organizationId: 1, workspaceId: 1 },
      {
        unique: true,
        partialFilterExpression: { scope: "workspace" },
        name: "workloadProfiles_workspace_scope",
      },
    );
  },
};
