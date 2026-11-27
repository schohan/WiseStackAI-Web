import { type Db, type ObjectId } from "mongodb";
import {
  PERMISSION_DEFINITIONS,
  ROLE_DEFINITIONS,
  type PermissionKey,
} from "../../modules/rbac/rbac.schema.js";
import type { Seed } from "./001-rbac.js";

/**
 * Idempotent sync of permissions and role mappings from rbac.schema.ts.
 * Replaces legacy incremental RBAC seeds (007–013, 015) for upgraded databases.
 */
export const seed016RbacSync: Seed = {
  name: "rbac-sync-from-schema",
  version: 16,
  async run(db: Db): Promise<void> {
    const permissionsCol = db.collection("permissions");
    const rolesCol = db.collection("roles");
    const rpCol = db.collection("rolePermissions");

    const permissionMap = new Map<PermissionKey, ObjectId>();

    for (const perm of PERMISSION_DEFINITIONS) {
      const existing = await permissionsCol.findOne({ key: perm.key });
      if (existing) {
        permissionMap.set(perm.key, existing._id);
        continue;
      }

      const result = await permissionsCol.insertOne({
        key: perm.key,
        description: perm.description,
        createdAt: new Date(),
      });
      permissionMap.set(perm.key, result.insertedId);
      console.log(`  ✓ Created permission: ${perm.key}`);
    }

    for (const roleDef of ROLE_DEFINITIONS) {
      const role = await rolesCol.findOne({ name: roleDef.name });
      if (!role) {
        console.log(`  – Role ${roleDef.name} not found. Skipping mappings.`);
        continue;
      }

      for (const permKey of roleDef.permissions) {
        const permissionId = permissionMap.get(permKey);
        if (!permissionId) {
          console.warn(`  ⚠ Permission not found for key: ${permKey}`);
          continue;
        }

        const existing = await rpCol.findOne({
          roleId: role._id,
          permissionId,
        });
        if (existing) continue;

        await rpCol.insertOne({ roleId: role._id, permissionId });
        console.log(`  ✓ Mapped ${roleDef.name} → ${permKey}`);
      }
    }
  },
};
