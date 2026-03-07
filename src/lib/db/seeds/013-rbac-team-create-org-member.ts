import { type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";

/**
 * One-time seed: add team.create to org_member so engineers can create teams
 * (e.g. from the Teams page). POST /api/orgs/[orgId]/teams requires team.create.
 * Schema updated in rbac.schema.ts.
 */
export const seed013RbacTeamCreateOrgMember: Seed = {
  name: "rbac-team-create-org-member",
  version: 13,
  async run(db: Db): Promise<void> {
    const rolesCollection = db.collection("roles");
    const rpCollection = db.collection("rolePermissions");
    const permissionsCollection = db.collection("permissions");

    const teamCreate = await permissionsCollection.findOne({ key: "team.create" });
    if (!teamCreate) {
      console.log("  – team.create permission not found. Run 001-rbac first.");
      return;
    }

    const orgMember = await rolesCollection.findOne({ name: "org_member" });
    if (!orgMember) {
      console.log("  – Role org_member not found. Skipping.");
      return;
    }

    const existing = await rpCollection.findOne({
      roleId: orgMember._id,
      permissionId: teamCreate._id,
    });
    if (existing) {
      console.log("  – org_member already has team.create.");
      return;
    }

    await rpCollection.insertOne({
      roleId: orgMember._id,
      permissionId: teamCreate._id,
    });
    console.log("  ✓ Mapped org_member → team.create");
  },
};
