import { type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";

/**
 * One-time seed: add preset.create (and for org_admin: preset.update, preset.delete)
 * so org_admin and org_member can create presets; only viewer remains read-only.
 * Schema already updated in rbac.schema.ts.
 */
export const seed008RbacPresetCreate: Seed = {
  name: "rbac-preset-create-org-admin-org-member",
  version: 8,
  async run(db: Db): Promise<void> {
    const rolesCollection = db.collection("roles");
    const rpCollection = db.collection("rolePermissions");
    const permissionsCollection = db.collection("permissions");

    const permKeys = ["preset.create", "preset.update", "preset.delete"] as const;
    const permDocs = await permissionsCollection
      .find({ key: { $in: [...permKeys] } })
      .toArray();
    const permMap = new Map(permDocs.map((p) => [p.key as string, p._id]));

    // org_admin: preset.create, preset.update, preset.delete
    const orgAdmin = await rolesCollection.findOne({ name: "org_admin" });
    if (orgAdmin) {
      for (const key of permKeys) {
        const permId = permMap.get(key);
        if (!permId) continue;
        const existing = await rpCollection.findOne({
          roleId: orgAdmin._id,
          permissionId: permId,
        });
        if (existing) {
          console.log(`  – org_admin already has ${key}.`);
          continue;
        }
        await rpCollection.insertOne({ roleId: orgAdmin._id, permissionId: permId });
        console.log(`  ✓ Mapped org_admin → ${key}`);
      }
    } else {
      console.log("  – Role org_admin not found. Skipping.");
    }

    // org_member: preset.create only
    const orgMember = await rolesCollection.findOne({ name: "org_member" });
    const createId = permMap.get("preset.create");
    if (orgMember && createId) {
      const existing = await rpCollection.findOne({
        roleId: orgMember._id,
        permissionId: createId,
      });
      if (existing) {
        console.log("  – org_member already has preset.create.");
      } else {
        await rpCollection.insertOne({
          roleId: orgMember._id,
          permissionId: createId,
        });
        console.log("  ✓ Mapped org_member → preset.create");
      }
    } else if (!orgMember) {
      console.log("  – Role org_member not found. Skipping.");
    }
  },
};
