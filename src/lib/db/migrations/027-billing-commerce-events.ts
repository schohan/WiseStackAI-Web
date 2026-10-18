import type { Db } from "mongodb";
import { BILLING_COMMERCE_EVENTS_COLLECTION } from "../../features/billing/workflows/accounts/commerce-event.schema.js";
import type { Migration } from "../migration-runner.js";

export const migration027BillingCommerceEvents: Migration = {
  name: "billing-commerce-events",
  version: 27,
  async up(db: Db): Promise<void> {
    const names = (await db.listCollections().toArray()).map((c) => c.name);
    if (!names.includes(BILLING_COMMERCE_EVENTS_COLLECTION)) {
      await db.createCollection(BILLING_COMMERCE_EVENTS_COLLECTION);
      console.log(`[027] Created collection ${BILLING_COMMERCE_EVENTS_COLLECTION}`);
    }

    const col = db.collection(BILLING_COMMERCE_EVENTS_COLLECTION);
    await col.createIndex({ organizationId: 1, createdAt: -1 });
    await col.createIndex(
      { idempotencyKey: 1 },
      {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: "string" } },
      },
    );
    await col.createIndex({ organizationId: 1, kind: 1, referenceId: 1 });
    console.log("[027] Ensured billing commerce event indexes");
  },
};
