import type { Db, ObjectId } from "mongodb";
import {
  PERMISSION_DEFINITIONS,
  ROLE_DEFINITIONS,
  type PermissionKey,
} from "../../modules/rbac/rbac.schema.js";

export interface Seed {
  name: string;
  version: number;
  run: (db: Db) => Promise<void>;
}

async function seedPermissions(db: Db): Promise<Map<PermissionKey, ObjectId>> {
  const collection = db.collection("permissions");
  const keyToId = new Map<PermissionKey, ObjectId>();

  for (const perm of PERMISSION_DEFINITIONS) {
    const existing = await collection.findOne({ key: perm.key });

    if (existing) {
      keyToId.set(perm.key, existing._id);
      console.log(`  – Permission already exists: ${perm.key}`);
      continue;
    }

    const result = await collection.insertOne({
      key: perm.key,
      description: perm.description,
      createdAt: new Date(),
    });

    keyToId.set(perm.key, result.insertedId);
    console.log(`  ✓ Created permission: ${perm.key}`);
  }

  return keyToId;
}

async function seedRolesAndMappings(
  db: Db,
  permissionMap: Map<PermissionKey, ObjectId>,
): Promise<void> {
  const rolesCollection = db.collection("roles");
  const rpCollection = db.collection("rolePermissions");

  for (const roleDef of ROLE_DEFINITIONS) {
    let roleId: ObjectId;

    const existing = await rolesCollection.findOne({ name: roleDef.name });

    if (existing) {
      roleId = existing._id;
      console.log(`  – Role already exists: ${roleDef.name}`);
    } else {
      const result = await rolesCollection.insertOne({
        name: roleDef.name,
        scope: roleDef.scope,
        description: roleDef.description,
        isSystem: true,
        createdAt: new Date(),
      });
      roleId = result.insertedId;
      console.log(`  ✓ Created role: ${roleDef.name}`);
    }

    for (const permKey of roleDef.permissions) {
      const permissionId = permissionMap.get(permKey);
      if (!permissionId) {
        console.warn(`  ⚠ Permission not found for key: ${permKey}`);
        continue;
      }

      const existingMapping = await rpCollection.findOne({
        roleId,
        permissionId,
      });

      if (existingMapping) {
        continue;
      }

      await rpCollection.insertOne({ roleId, permissionId });
      console.log(`    ✓ Mapped ${roleDef.name} → ${permKey}`);
    }
  }
}

export const seed001Rbac: Seed = {
  name: "rbac-roles-and-permissions",
  version: 1,
  async run(db: Db): Promise<void> {
    console.log("[seed-001] Seeding permissions …");
    const permissionMap = await seedPermissions(db);

    console.log(`[seed-001] Seeding roles and role-permission mappings …`);
    await seedRolesAndMappings(db, permissionMap);

    console.log("[seed-001] RBAC seed complete.");
  },
};
