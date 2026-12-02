import type { Db } from "mongodb";
import { BILLING_ACCOUNTS_COLLECTION } from "../../features/billing/workflows/accounts/billing.schema.js";
import type { Migration } from "../migration-runner.js";

/**
 * Rename billingAccounts.limits.maxProjects → maxProjects (project tier cap).
 */
export const migration008BillingMaxProjects: Migration = {
  name: "billing-max-projects",
  version: 8,
  async up(db: Db): Promise<void> {
    const accounts = db.collection(BILLING_ACCOUNTS_COLLECTION);
    const cursor = accounts.find({
      "limits.maxProjects": { $exists: true },
    });

    let updated = 0;
    for await (const doc of cursor) {
      const limits = doc.limits as Record<string, unknown>;
      const maxProjects = limits.maxProjects;
      await accounts.updateOne(
        { _id: doc._id },
        {
          $set: { "limits.maxProjects": maxProjects, updatedAt: new Date() },
          $unset: { "limits.maxProjects": "" },
        },
      );
      updated++;
    }

    if (updated > 0) {
      console.log(
        `  ✓ Renamed limits.maxProjects → maxProjects on ${updated} billing account(s)`,
      );
    }
  },
};
