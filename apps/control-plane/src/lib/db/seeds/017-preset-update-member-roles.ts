import { type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";

const ROLES = ["team_member", "org_member"] as const;
const PERMISSION = "project.update";

/**
 * Grant project.update to roles that already have project.create so project
 * creators can rename projects after creation.
 */
export const seed017ProjectUpdateMemberRoles: Seed = {
  name: "project-update-for-member-roles",
  version: 17,
  async run(db: Db): Promise<void> {
    const permissionsCol = db.collection("permissions");
    const rolesCol = db.collection("roles");
    const rpCol = db.collection("rolePermissions");

    const permission = await permissionsCol.findOne({ key: PERMISSION });
    if (!permission) {
      console.warn(`  ⚠ Permission not found: ${PERMISSION}`);
      return;
    }

    for (const roleName of ROLES) {
      const role = await rolesCol.findOne({ name: roleName });
      if (!role) {
        console.log(`  – Role ${roleName} not found. Skipping.`);
        continue;
      }

      const existing = await rpCol.findOne({
        roleId: role._id,
        permissionId: permission._id,
      });
      if (existing) {
        console.log(`  – ${roleName} already has ${PERMISSION}`);
        continue;
      }

      await rpCol.insertOne({ roleId: role._id, permissionId: permission._id });
      console.log(`  ✓ Mapped ${roleName} → ${PERMISSION}`);
    }
  },
};
