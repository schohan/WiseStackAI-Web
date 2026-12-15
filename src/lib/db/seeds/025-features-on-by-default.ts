import { ObjectId, type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import {
  SYSTEM_CONFIG_COLLECTION,
  DEFAULT_FEATURE_FLAGS,
  FEATURE_FLAG_KEYS,
  BILLING_TIERS,
} from "../../modules/system-config/system-config.schema.js";

const SYSTEM_ACTOR_ID = new ObjectId("000000000000000000000000");

/** Former release flags that are now on for every plan. */
const FORMER_RELEASE_KEYS = ["enableQuickCompare", "enableCustomBenchmark"] as const;

/**
 * Every feature except drift monitoring is now on for every plan.
 *
 * Seeds 003, 019 and 020 wrote tier rows with the old per-plan defaults, and
 * a tier row beats the plan default, so those rows would keep features off.
 * Rewrite the rows the seeds wrote (updatedBy is the system actor) and leave
 * any row a superadmin changed. Quick Compare and Benchmarks were canary
 * releases; drop their global rollout rows so they follow the plan default.
 * Per-tenant overrides stay as they are.
 */
export const seed025FeaturesOnByDefault: Seed = {
  name: "features-on-by-default",
  version: 25,
  async run(db: Db): Promise<void> {
    const config = db.collection(SYSTEM_CONFIG_COLLECTION);
    const now = new Date();
    let updated = 0;

    for (const tier of BILLING_TIERS) {
      for (const key of FEATURE_FLAG_KEYS) {
        const result = await config.updateOne(
          {
            key,
            scope: "tier",
            scopeId: tier,
            updatedBy: SYSTEM_ACTOR_ID,
            value: { $ne: DEFAULT_FEATURE_FLAGS[tier][key] },
          },
          { $set: { value: DEFAULT_FEATURE_FLAGS[tier][key], updatedAt: now } },
        );
        updated += result.modifiedCount;
      }
    }

    const released = await config.deleteMany({
      key: { $in: [...FORMER_RELEASE_KEYS] },
      scope: "global",
    });

    console.log(
      `[seed-025] Tier flags updated: ${updated}. Rollout rows cleared: ${released.deletedCount}.`,
    );
  },
};
