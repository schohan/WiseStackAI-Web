import { ObjectId, type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import { seed016RbacSync } from "./016-rbac-sync.js";
import {
  SYSTEM_CONFIG_COLLECTION,
  DEFAULT_FEATURE_FLAGS,
  BILLING_TIERS,
} from "../../modules/system-config/system-config.schema.js";
import {
  DEFAULT_SCORING_PROFILE,
  MODEL_SCORING_CONFIG_KEY,
} from "../../features/model-scoring/workflows/scoring/model-scoring.schema.js";

const SYSTEM_ACTOR_ID = new ObjectId("000000000000000000000000");

export const seed019ModelScoringAndTrials: Seed = {
  name: "model-scoring-and-trials",
  version: 19,
  async run(db: Db): Promise<void> {
    await seed016RbacSync.run(db);

    const config = db.collection(SYSTEM_CONFIG_COLLECTION);
    const now = new Date();

    for (const tier of BILLING_TIERS) {
      const filter = {
        key: "enableModelMatcher",
        scope: "tier",
        scopeId: tier,
      };
      const existing = await config.findOne(filter);
      if (existing) continue;
      await config.insertOne({
        key: "enableModelMatcher",
        value: DEFAULT_FEATURE_FLAGS[tier].enableModelMatcher,
        valueType: "boolean",
        scope: "tier",
        scopeId: tier,
        description: `Feature flag: enableModelMatcher for ${tier} tier`,
        updatedBy: SYSTEM_ACTOR_ID,
        updatedAt: now,
      });
      console.log(`  ✓ enableModelMatcher for ${tier}`);
    }

    const scoringFilter = {
      key: MODEL_SCORING_CONFIG_KEY,
      scope: "global",
    };
    const scoringExisting = await config.findOne(scoringFilter);
    if (!scoringExisting) {
      await config.insertOne({
        key: MODEL_SCORING_CONFIG_KEY,
        value: DEFAULT_SCORING_PROFILE,
        valueType: "json",
        scope: "global",
        description: "Global model scoring weights and category benchmark map",
        updatedBy: SYSTEM_ACTOR_ID,
        updatedAt: now,
      });
      console.log("  ✓ modelScoring global profile");
    }
  },
};
