import { type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";

/**
 * One-time seed: add billing.view to org_admin so they can see the billing screen.
 * GET /api/orgs/[orgId]/billing requires billing.view; org_admin had billing.manage
 * but not billing.view, so the billing page returned 403. Schema already updated
 * in rbac.schema.ts.
 */
export const seed011RbacBillingViewOrgAdmin: Seed = {
  name: "rbac-billing-view-org-admin",
  version: 11,
  async run(db: Db): Promise<void> {
    const rolesCollection = db.collection("roles");
    const rpCollection = db.collection("rolePermissions");
    const permissionsCollection = db.collection("permissions");

    const billingView = await permissionsCollection.findOne({ key: "billing.view" });
    if (!billingView) {
      console.log("  – billing.view permission not found. Run 001-rbac first.");
      return;
    }

    const orgAdmin = await rolesCollection.findOne({ name: "org_admin" });
    if (!orgAdmin) {
      console.log("  – Role org_admin not found. Skipping.");
      return;
    }

    const existing = await rpCollection.findOne({
      roleId: orgAdmin._id,
      permissionId: billingView._id,
    });
    if (existing) {
      console.log("  – org_admin already has billing.view.");
      return;
    }

    await rpCollection.insertOne({
      roleId: orgAdmin._id,
      permissionId: billingView._id,
    });
    console.log("  ✓ Mapped org_admin → billing.view");
  },
};
