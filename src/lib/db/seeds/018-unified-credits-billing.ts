import type { Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import { BILLING_ACCOUNTS_COLLECTION } from "../../features/billing/workflows/accounts/billing.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../modules/organization/organization.schema.js";
import { TIER_LIMITS } from "../../features/billing/workflows/accounts/billing.schema.js";
import { FREE_SEED_CREDITS } from "../../features/billing/workflows/accounts/plan-config.js";

const LEGACY_PLAN_MAP: Record<string, string> = {
  team: "starter",
  platform: "growth",
};

export const seed018UnifiedCreditsBilling: Seed = {
  name: "unified-credits-billing-migration",
  version: 18,
  async run(db: Db): Promise<void> {
    const now = new Date();

    for (const [legacy, modern] of Object.entries(LEGACY_PLAN_MAP)) {
      await db.collection(ORGANIZATIONS_COLLECTION).updateMany(
        { plan: legacy },
        { $set: { plan: modern, updatedAt: now } },
      );
      await db.collection(BILLING_ACCOUNTS_COLLECTION).updateMany(
        { plan: legacy },
        {
          $set: {
            plan: modern,
            limits: TIER_LIMITS[modern as keyof typeof TIER_LIMITS],
            updatedAt: now,
          },
        },
      );
    }

    const freeAccounts = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .find({ plan: "free", creditBalance: { $in: [0, null] } })
      .toArray();

    for (const account of freeAccounts) {
      await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne(
        { _id: account._id },
        {
          $set: {
            creditBalance: FREE_SEED_CREDITS,
            limits: TIER_LIMITS.free,
            updatedAt: now,
          },
        },
      );
    }

    console.log(
      `[seed018] Migrated legacy plans; seeded ${freeAccounts.length} free accounts with ${FREE_SEED_CREDITS} credits`,
    );
  },
};
