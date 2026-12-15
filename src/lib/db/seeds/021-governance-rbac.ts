import type { Db } from "mongodb";
import { ROLE_DEFINITIONS } from "../../modules/rbac/rbac.schema.js";
import type { Seed } from "./001-rbac.js";

export const seed021GovernanceRbac: Seed = {
  name: "governance-rbac",
  version: 21,
  async run(db: Db): Promise<void> {
    for (const roleDef of ROLE_DEFINITIONS) {
      const role = await db.collection("roles").findOne({ name: roleDef.name });
      if (!role) continue;
      for (const key of roleDef.permissions) {
        if (!key.startsWith("compliance.") && key !== "audit.read") continue;
        const permission = await db.collection("permissions").findOne({ key });
        if (!permission) continue;
        await db.collection("rolePermissions").updateOne(
          { roleId: role._id, permissionId: permission._id },
          { $setOnInsert: { roleId: role._id, permissionId: permission._id } },
          { upsert: true },
        );
      }
    }
  },
};
