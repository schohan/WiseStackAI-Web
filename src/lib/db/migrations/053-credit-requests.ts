import type { Db } from "mongodb";
import { CREDIT_REQUESTS_COLLECTION } from "../../features/billing/workflows/accounts/credit-limits.js";
import type { Migration } from "../migration-runner.js";

/** One open credit request for each person and limit in a month. Approved ones are read on every limited charge. */
export const migration053CreditRequests: Migration = {
  name: "credit-requests",
  version: 53,
  async up(db: Db): Promise<void> {
    const requests = db.collection(CREDIT_REQUESTS_COLLECTION);
    await requests.createIndex(
      { organizationId: 1, userId: 1, scope: 1, targetId: 1, month: 1 },
      { name: "creditRequests_one_open", unique: true, partialFilterExpression: { status: "open" } },
    );
    await requests.createIndex(
      { organizationId: 1, status: 1, month: 1 },
      { name: "creditRequests_org_status_month" },
    );
  },
};
