import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";

/**
 * better-auth counts sign-in attempts in `rateLimits` (rateLimit.storage = "database"), so all
 * web replicas share one count. It looks rows up by key on every auth request.
 * Not unique: better-auth reads then writes, and a race must not fail a sign-in.
 */
export const migration044AuthRateLimits: Migration = {
  name: "auth-rate-limits",
  version: 44,
  async up(db: Db): Promise<void> {
    await db.collection("rateLimits").createIndex({ key: 1 });
  },
};
