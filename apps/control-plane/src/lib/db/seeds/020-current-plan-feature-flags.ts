import { ObjectId, type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import {
  SYSTEM_CONFIG_COLLECTION,
  DEFAULT_FEATURE_FLAGS,
  FEATURE_FLAG_KEYS,
  BILLING_TIERS,
} from "../../modules/system-config/system-config.schema.js";

const SYSTEM_ACTOR_ID = new ObjectId("000000000000000000000000");

/**
 * Backfill tier feature flags for current plan ids (starter, growth, business).
 * Seed 003 only wrote free/team/platform/enterprise, so a Starter org had no
 * enableModelMatcher row and the Model Matcher tab stayed hidden.
 */
export const seed020CurrentPlanFeatureFlags: Seed = {
  name: "current-plan-feature-flags",
  version: 20,
  async run(db: Db): Promise<void> {
    const config = db.collection(SYSTEM_CONFIG_COLLECTION);
    const now = new Date();
    let created = 0;

    for (const tier of BILLING_TIERS) {
      const flags = DEFAULT_FEATURE_FLAGS[tier];
      for (const flagKey of FEATURE_FLAG_KEYS) {
        const filter = {
          key: flagKey,
          scope: "tier" as const,
          scopeId: tier,
        };
        const existing = await config.findOne(filter);
        if (existing) continue;
        await config.insertOne({
          ...filter,
          value: flags[flagKey],
          valueType: "boolean",
          description: `Feature flag: ${flagKey} for ${tier} tier`,
          updatedBy: SYSTEM_ACTOR_ID,
          updatedAt: now,
        });
        created++;
      }
    }

    console.log(`[seed-020] Current-plan feature flags: ${created} created.`);
  },
};
