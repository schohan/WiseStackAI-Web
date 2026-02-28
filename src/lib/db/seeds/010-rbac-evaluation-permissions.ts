import { type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";

/**
 * One-time seed: align evaluation permissions with presets/datasets — org_admin and
 * org_member get evaluation.run, evaluation.read, evaluation.export; team_admin and
 * team_member get evaluation.read and evaluation.export (team_admin/team_member
 * already had evaluation.run). Only viewer remains read-only. Schema already
 * updated in rbac.schema.ts.
 */
const EVAL_KEYS = ["evaluation.run", "evaluation.read", "evaluation.export"] as const;

export const seed010RbacEvaluationPermissions: Seed = {
  name: "rbac-evaluation-permissions-align-with-presets",
  version: 10,
  async run(db: Db): Promise<void> {
    const rolesCollection = db.collection("roles");
    const rpCollection = db.collection("rolePermissions");
    const permissionsCollection = db.collection("permissions");

    const permDocs = await permissionsCollection
      .find({ key: { $in: [...EVAL_KEYS] } })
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

    // org_admin: full evaluation.*
    for (const key of EVAL_KEYS) {
      await addPermission("org_admin", key);
    }

    // org_member: evaluation.run, evaluation.read, evaluation.export
    for (const key of EVAL_KEYS) {
      await addPermission("org_member", key);
    }

    // team_admin: evaluation.read, evaluation.export (already has evaluation.run)
    await addPermission("team_admin", "evaluation.read");
    await addPermission("team_admin", "evaluation.export");

    // team_member: evaluation.export (already has evaluation.run, evaluation.read)
    await addPermission("team_member", "evaluation.export");
  },
};
