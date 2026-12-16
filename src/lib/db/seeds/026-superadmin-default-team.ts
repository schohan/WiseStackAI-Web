import type { Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import { seed006SuperadminDefaultOrg } from "./006-superadmin-default-org.js";

/**
 * Seed 006 used to stop after making the superadmin an org admin of the Default
 * org, so the superadmin had to create a team before using the dashboard or
 * projects. Seed 006 now also creates the General team and the superadmin's
 * team_admin membership; rerunning it (idempotent) brings existing databases up to date.
 */
export const seed026SuperadminDefaultTeam: Seed = {
  name: "superadmin-default-team",
  version: 26,
  async run(db: Db): Promise<void> {
    await seed006SuperadminDefaultOrg.run(db);
  },
};
