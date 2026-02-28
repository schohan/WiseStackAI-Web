import { type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";

/**
 * One-time seed: align dataset permissions with presets — org_admin and org_member
 * get full dataset.* (or create+read), team_admin gets dataset.read and dataset.delete.
 * Only viewer remains read-only. Schema already updated in rbac.schema.ts.
 */
const DATASET_KEYS = ["dataset.create", "dataset.read", "dataset.update", "dataset.delete"] as const;

export const seed009RbacDatasetPermissions: Seed = {
  name: "rbac-dataset-permissions-align-with-presets",
  version: 9,
  async run(db: Db): Promise<void> {
    const rolesCollection = db.collection("roles");
    const rpCollection = db.collection("rolePermissions");
    const permissionsCollection = db.collection("permissions");

    const permDocs = await permissionsCollection
      .find({ key: { $in: [...DATASET_KEYS] } })
      .toArray();
    const permMap = new Map(permDocs.map((p) => [p.key as string, p._id]));

    async function addPermission(roleName: string, permissionKey: string): Promise<void> {
      const role = await rolesCollection.findOne({ name: roleName });
      const permId = permMap.get(permissionKey);
      if (!role || !permId) return;
      const existing = await rpCollection.findOne({
        roleId: role._id,
        permissionId: permId,
      });
      if (existing) {
        console.log(`  – ${roleName} already has ${permissionKey}.`);
        return;
      }
      await rpCollection.insertOne({ roleId: role._id, permissionId: permId });
      console.log(`  ✓ Mapped ${roleName} → ${permissionKey}`);
    }

    // org_admin: full dataset.*
    for (const key of DATASET_KEYS) {
      await addPermission("org_admin", key);
    }

    // org_member: dataset.create, dataset.read
    await addPermission("org_member", "dataset.create");
    await addPermission("org_member", "dataset.read");

    // team_admin: dataset.read, dataset.delete (already had create, update)
    await addPermission("team_admin", "dataset.read");
    await addPermission("team_admin", "dataset.delete");
  },
};
