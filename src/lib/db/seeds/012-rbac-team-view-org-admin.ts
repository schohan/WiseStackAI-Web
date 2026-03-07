import { type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";

/**
 * One-time seed: add team.view to org_admin so they can list teams and view
 * team details/memberships. GET /api/orgs/[orgId]/teams and team detail/members
 * require team.view; org_admin had team.manage but not team.view, so the
 * Invite modal (and any Teams page) could not load teams. Schema updated in
 * rbac.schema.ts (org_admin now includes team.view).
 */
export const seed012RbacTeamViewOrgAdmin: Seed = {
  name: "rbac-team-view-org-admin",
  version: 12,
  async run(db: Db): Promise<void> {
    const rolesCollection = db.collection("roles");
    const rpCollection = db.collection("rolePermissions");
    const permissionsCollection = db.collection("permissions");

    const teamView = await permissionsCollection.findOne({ key: "team.view" });
    if (!teamView) {
      console.log("  – team.view permission not found. Run 001-rbac first.");
      return;
    }

    const orgAdmin = await rolesCollection.findOne({ name: "org_admin" });
    if (!orgAdmin) {
      console.log("  – Role org_admin not found. Skipping.");
      return;
    }

    const existing = await rpCollection.findOne({
      roleId: orgAdmin._id,
      permissionId: teamView._id,
    });
    if (existing) {
      console.log("  – org_admin already has team.view.");
      return;
    }

    await rpCollection.insertOne({
      roleId: orgAdmin._id,
      permissionId: teamView._id,
    });
    console.log("  ✓ Mapped org_admin → team.view");
  },
};
