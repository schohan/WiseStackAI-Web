import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { API_RATE_LIMITS_COLLECTION } from "../../modules/api-key/api-rate-limit.js";

/**
 * Per-org API key request counts, one document per minute (`apiRateLimitPerMinute`). The TTL index
 * removes each window once its `expiresAt` passes.
 */
export const migration047ApiRateLimits: Migration = {
  name: "api-rate-limits",
  version: 47,
  async up(db: Db): Promise<void> {
    await db.collection(API_RATE_LIMITS_COLLECTION).createIndex(
      { expiresAt: 1 },
      { expireAfterSeconds: 0, name: "expiresAt_ttl" },
    );
  },
};
