import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { ensureGeneralTeam, ensureOrgMembersOnGeneralTeam } from "../backfill-team-scoped-data.js";

export const migration009BackfillOrgMemberTeamMemberships: Migration = {
	name: "backfill-org-member-team-memberships",
	version: 9,
	async up(db: Db): Promise<void> {
		console.log("  Backfilling default team memberships for org members …");

		const orgIds = await db.collection("organizations").distinct("_id");
		let added = 0;

		for (const orgIdRaw of orgIds) {
			const { teamId: generalTeamId } = await ensureGeneralTeam(db, orgIdRaw);
			added += await ensureOrgMembersOnGeneralTeam(db, orgIdRaw, generalTeamId);
		}

		if (added > 0) {
			console.log(`  ✓ Org member team memberships added: ${added}`);
		} else {
			console.log("  ✓ No org member team memberships needed");
		}
	},
};
