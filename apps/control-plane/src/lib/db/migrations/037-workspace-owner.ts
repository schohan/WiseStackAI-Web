import type { Db } from "mongodb";
import { PRESETS_COLLECTION } from "../../modules/presets/preset.schema.js";
import type { Migration } from "../migration-runner.js";

/** Workspaces get an explicit owner, starting as their creator. */
export const migration037WorkspaceOwner: Migration = {
  name: "workspace-owner",
  version: 37,
  async up(db: Db): Promise<void> {
    const presets = db.collection(PRESETS_COLLECTION);
    await presets.updateMany(
      { presetKind: "workspace", ownerId: { $exists: false } },
      [{ $set: { ownerId: "$createdBy" } }],
    );
    await presets.createIndex({ organizationId: 1, ownerId: 1 });
  },
};
