import { type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";

const COLLECTION_PERMISSION_KEYS = [
  "collection.create",
  "collection.read",
  "collection.update",
  "collection.delete",
] as const;

const ROLE_PERMISSIONS: Record<string, readonly (typeof COLLECTION_PERMISSION_KEYS)[number][]> = {
  org_admin: [...COLLECTION_PERMISSION_KEYS],
  org_member: ["collection.create", "collection.read", "collection.update"],
  team_admin: [...COLLECTION_PERMISSION_KEYS],
  team_member: ["collection.create", "collection.read", "collection.update"],
  viewer: ["collection.read"],
};

/**
 * Adds model collection permissions and maps them to standard roles.
 */
export const seed015RbacCollectionPermissions: Seed = {
  name: "rbac-collection-permissions",
  version: 15,
  async run(db: Db): Promise<void> {
    const permissionsCol = db.collection("permissions");
    const rolesCol = db.collection("roles");
    const rpCol = db.collection("rolePermissions");

    const definitions: Record<string, string> = {
      "collection.create": "Create model collections",
      "collection.read": "View model collections",
      "collection.update": "Update model collections",
      "collection.delete": "Delete model collections",
    };

    const permIds = new Map<string, import("mongodb").ObjectId>();

    for (const key of COLLECTION_PERMISSION_KEYS) {
      let perm = await permissionsCol.findOne({ key });
      if (!perm) {
        const result = await permissionsCol.insertOne({
          key,
          description: definitions[key],
          createdAt: new Date(),
        });
        perm = { _id: result.insertedId, key };
        console.log(`  ✓ Created permission: ${key}`);
      } else {
        console.log(`  – Permission already exists: ${key}`);
      }
      permIds.set(key, perm._id);
    }

    for (const [roleName, keys] of Object.entries(ROLE_PERMISSIONS)) {
      const role = await rolesCol.findOne({ name: roleName });
      if (!role) {
        console.log(`  – Role ${roleName} not found. Skipping.`);
        continue;
      }

      for (const key of keys) {
        const permissionId = permIds.get(key);
        if (!permissionId) continue;

        const existing = await rpCol.findOne({ roleId: role._id, permissionId });
        if (existing) continue;

        await rpCol.insertOne({ roleId: role._id, permissionId });
        console.log(`  ✓ Mapped ${roleName} → ${key}`);
      }
    }
  },
};
