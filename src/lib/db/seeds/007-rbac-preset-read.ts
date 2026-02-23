import { type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";

/**
 * One-time seed: add preset.read to org_admin and team_admin so they can
 * access the presets API (list/view). Schema already updated in rbac.schema.ts.
 */
export const seed007RbacPresetRead: Seed = {
  name: "rbac-preset-read-org-admin-team-admin",
  version: 7,
  async run(db: Db): Promise<void> {
    const rolesCollection = db.collection("roles");
    const rpCollection = db.collection("rolePermissions");

    const presetReadPerm = await db
      .collection("permissions")
      .findOne({ key: "preset.read" });
    if (!presetReadPerm) {
      console.log("  – preset.read permission not found. Run 001-rbac first.");
      return;
    }

    for (const roleName of ["org_admin", "team_admin"] as const) {
      const role = await rolesCollection.findOne({ name: roleName });
      if (!role) {
        console.log(`  – Role ${roleName} not found. Skipping.`);
        continue;
      }

      const existing = await rpCollection.findOne({
        roleId: role._id,
        permissionId: presetReadPerm._id,
      });
      if (existing) {
        console.log(`  – ${roleName} already has preset.read.`);
        continue;
      }

      await rpCollection.insertOne({
        roleId: role._id,
        permissionId: presetReadPerm._id,
      });
      console.log(`  ✓ Mapped ${roleName} → preset.read`);
    }
  },
};
