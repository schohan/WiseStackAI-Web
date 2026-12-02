import type { Db } from "mongodb";
import { PROJECTS_COLLECTION } from "../../modules/projects/project.schema.js";
import type { Migration } from "../migration-runner.js";

/**
 * Backfill project lifecycle status. Existing projects predate the
 * `status` field and are all considered active.
 */
export const migration006ProjectStatus: Migration = {
  name: "project-status",
  version: 6,
  async up(db: Db): Promise<void> {
    const result = await db.collection(PROJECTS_COLLECTION).updateMany(
      { status: { $exists: false } },
      { $set: { status: "active", updatedAt: new Date() } },
    );
    if (result.modifiedCount > 0) {
      console.log(
        `  ✓ Backfilled status=active on ${result.modifiedCount} project(s)`,
      );
    }
  },
};
