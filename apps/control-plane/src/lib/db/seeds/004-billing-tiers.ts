import type { Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import {
  SYSTEM_CONFIG_COLLECTION,
} from "../../modules/system-config/system-config.schema.js";
import {
  TIER_LIMITS,
} from "../../features/billing/workflows/accounts/billing.schema.js";
import type { OrganizationPlan } from "../../modules/organization/organization.schema.js";
import { ObjectId } from "mongodb";

const SYSTEM_ACTOR_ID = new ObjectId("000000000000000000000000");

const PLANS: OrganizationPlan[] = [
  "free",
  "starter",
  "growth",
  "business",
  "enterprise",
];

export const seed004BillingTiers: Seed = {
  name: "billing-tier-definitions",
  version: 4,
  async run(db: Db): Promise<void> {
    const collection = db.collection(SYSTEM_CONFIG_COLLECTION);
    const now = new Date();

    let created = 0;
    let skipped = 0;

    for (const plan of PLANS) {
      const limits = TIER_LIMITS[plan];

      const filter = {
        key: "billingTierLimits",
        scope: "tier" as const,
        scopeId: plan,
      };

      const existing = await collection.findOne(filter);
      if (existing) {
        skipped++;
        continue;
      }

      await collection.insertOne({
        ...filter,
        value: limits,
        valueType: "json",
        description: `Billing tier limits for ${plan} plan`,
        updatedBy: SYSTEM_ACTOR_ID,
        updatedAt: now,
      });
      created++;
    }

    console.log(
      `[seed-004] Billing tiers: ${created} created, ${skipped} already existed.`,
    );
    console.log("[seed-004] Billing tier definitions seed complete.");
  },
};
