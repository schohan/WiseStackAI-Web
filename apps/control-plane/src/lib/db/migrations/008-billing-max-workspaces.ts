import type { Db } from "mongodb";
import { BILLING_ACCOUNTS_COLLECTION } from "../../features/billing/workflows/accounts/billing.schema.js";
import type { Migration } from "../migration-runner.js";

/**
 * Rename billingAccounts.limits.maxPresets → maxWorkspaces (workspace tier cap).
 */
export const migration008BillingMaxWorkspaces: Migration = {
  name: "billing-max-workspaces",
  version: 8,
  async up(db: Db): Promise<void> {
    const accounts = db.collection(BILLING_ACCOUNTS_COLLECTION);
    const cursor = accounts.find({
      "limits.maxPresets": { $exists: true },
    });

    let updated = 0;
    for await (const doc of cursor) {
      const limits = doc.limits as Record<string, unknown>;
      const maxWorkspaces = limits.maxPresets;
      await accounts.updateOne(
        { _id: doc._id },
        {
          $set: { "limits.maxWorkspaces": maxWorkspaces, updatedAt: new Date() },
          $unset: { "limits.maxPresets": "" },
        },
      );
      updated++;
    }

    if (updated > 0) {
      console.log(
        `  ✓ Renamed limits.maxPresets → maxWorkspaces on ${updated} billing account(s)`,
      );
    }
  },
};
