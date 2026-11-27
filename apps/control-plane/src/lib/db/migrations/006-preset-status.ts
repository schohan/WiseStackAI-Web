import type { Db } from "mongodb";
import { PRESETS_COLLECTION } from "../../modules/presets/preset.schema.js";
import type { Migration } from "../migration-runner.js";

/**
 * Backfill workspace lifecycle status. Existing presets predate the
 * `status` field and are all considered active.
 */
export const migration006PresetStatus: Migration = {
  name: "preset-status",
  version: 6,
  async up(db: Db): Promise<void> {
    const result = await db.collection(PRESETS_COLLECTION).updateMany(
      { status: { $exists: false } },
      { $set: { status: "active", updatedAt: new Date() } },
    );
    if (result.modifiedCount > 0) {
      console.log(
        `  ✓ Backfilled status=active on ${result.modifiedCount} preset(s)`,
      );
    }
  },
};
