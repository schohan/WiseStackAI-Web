import type { Db } from "mongodb";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
} from "../../features/billing/workflows/accounts/billing.schema.js";
import type { Migration } from "../migration-runner.js";

/**
 * One payment adds credits once, and one Stripe customer or subscription belongs to one
 * organization. Partial, because most ledger rows aren't payments and most accounts have no Stripe ids.
 */
export const migration051PaymentSafety: Migration = {
  name: "payment-safety",
  version: 51,
  async up(db: Db): Promise<void> {
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).createIndex(
      { grantKey: 1 },
      {
        name: "creditUsage_grant_key",
        unique: true,
        partialFilterExpression: { grantKey: { $type: "string" } },
      },
    );
    const accounts = db.collection(BILLING_ACCOUNTS_COLLECTION);
    await accounts.createIndex(
      { stripeCustomerId: 1 },
      {
        name: "billingAccounts_stripe_customer",
        unique: true,
        partialFilterExpression: { stripeCustomerId: { $type: "string" } },
      },
    );
    await accounts.createIndex(
      { stripeSubscriptionId: 1 },
      {
        name: "billingAccounts_stripe_subscription",
        unique: true,
        partialFilterExpression: { stripeSubscriptionId: { $type: "string" } },
      },
    );
  },
};
