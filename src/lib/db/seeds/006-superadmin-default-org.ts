import { ObjectId, type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import { superadmin as superadminConfig } from "../../config.js";
import { AUTH_COLLECTIONS } from "../../modules/auth/auth.schema.js";
import { BillingRepository } from "../../features/billing/workflows/accounts/billing.repository.js";
import { OrganizationRepository } from "../../modules/organization/organization.repository.js";
import { normalizeOrganizationPlan } from "../../modules/organization/organization.schema.js";
import { ensureDefaultTeamMembership } from "../backfill-team-scoped-data.js";

const DEFAULT_ORG_SLUG = "default";

export const seed006SuperadminDefaultOrg: Seed = {
  name: "superadmin-default-org",
  version: 6,
  async run(db: Db): Promise<void> {
    const usersCollection = db.collection(AUTH_COLLECTIONS.users);
    const membershipsCollection = db.collection("memberships");
    const rolesCollection = db.collection("roles");

    const email = superadminConfig.email;
    const superadminUser = await usersCollection.findOne({ email });
    if (!superadminUser) {
      console.log(
        "  – Superadmin user not found. Run 002-superadmin seed first. Skipping.",
      );
      return;
    }

    const userId =
      typeof superadminUser._id === "string"
        ? new ObjectId(superadminUser._id)
        : (superadminUser._id as ObjectId);

    const orgRepo = new OrganizationRepository(db);
    let defaultOrg = await orgRepo.findBySlug(DEFAULT_ORG_SLUG);
    if (!defaultOrg) {
      defaultOrg = await orgRepo.create(
        {
          name: "Default",
          slug: DEFAULT_ORG_SLUG,
          plan: "free",
          ownerEmail: "",
        },
        null,
      );
      console.log("  ✓ Created default organization");
    } else {
      console.log("  – Default organization already exists");
    }

    const billingRepo = new BillingRepository(db, defaultOrg._id);
    const existingBilling = await billingRepo.findByOrg();
    if (!existingBilling) {
      await billingRepo.create(
        normalizeOrganizationPlan(
          typeof defaultOrg.plan === "string" ? defaultOrg.plan : "free",
        ),
      );
      console.log("  ✓ Created billing account for default organization");
    } else {
      console.log("  – Default organization billing account already exists");
    }

    const orgAdminRole = await rolesCollection.findOne({ name: "org_admin" });
    if (!orgAdminRole) {
      throw new Error(
        "[seed-006] org_admin role not found. Ensure 001-rbac seed has run.",
      );
    }

    const existingMembership = await membershipsCollection.findOne({
      userId,
      organizationId: defaultOrg._id,
      teamId: null,
    });
    if (existingMembership) {
      console.log("  – Superadmin already has membership in default org.");
    } else {
      const now = new Date();
      await membershipsCollection.insertOne({
        userId,
        organizationId: defaultOrg._id,
        teamId: null,
        roleId: orgAdminRole._id,
        createdAt: now,
        updatedAt: now,
      });
      console.log("  ✓ Added superadmin to default organization");
    }

    // Workflow screens (dashboard, projects) need an active team, so give the
    // superadmin team_admin on the Default org's General team, creating it if needed.
    const addedToTeam = await ensureDefaultTeamMembership(
      db,
      defaultOrg._id,
      userId,
      "org_admin",
    );
    console.log(
      addedToTeam
        ? "  ✓ Added superadmin to the default organization's General team"
        : "  – Superadmin already belongs to a team in default org.",
    );

    console.log("[seed-006] Superadmin default org seed complete.");
  },
};
