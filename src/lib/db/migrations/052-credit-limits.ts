import type { Db } from "mongodb";
import { CREDIT_LIMITS_COLLECTION } from "../../features/billing/workflows/accounts/credit-limits.js";
import type { Migration } from "../migration-runner.js";

/** One monthly credit limit for each role, project or person in an organization. */
export const migration052CreditLimits: Migration = {
  name: "credit-limits",
  version: 52,
  async up(db: Db): Promise<void> {
    await db.collection(CREDIT_LIMITS_COLLECTION).createIndex(
      { organizationId: 1, scope: 1, targetId: 1 },
      { name: "creditLimits_org_target", unique: true },
    );
  },
};
