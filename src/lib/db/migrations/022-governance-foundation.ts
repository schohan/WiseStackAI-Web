import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { COMPLIANCE_POLICIES_COLLECTION } from "../../modules/compliance/compliance.schema.js";

export const migration022GovernanceFoundation: Migration = {
  name: "governance-foundation",
  version: 22,
  async up(db: Db): Promise<void> {
    const policies = db.collection(COMPLIANCE_POLICIES_COLLECTION);
    await policies.createIndex(
      { organizationId: 1, name: 1 },
      { unique: true, name: "compliancePolicies_org_name" },
    );
    await policies.createIndex(
      { organizationId: 1, status: 1 },
      { name: "compliancePolicies_org_status" },
    );
    await db.collection("auditLogs").createIndex(
      { organizationId: 1, action: 1, timestamp: -1 },
      { name: "auditLogs_org_action_time" },
    );
    await db.collection("auditLogs").createIndex(
      { organizationId: 1, resourceType: 1, timestamp: -1 },
      { name: "auditLogs_org_resource_time" },
    );
  },
};
