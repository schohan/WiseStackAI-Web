import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { backfillTeamScopedData } from "../backfill-team-scoped-data.js";

export const migration004BackfillTeamScopedData: Migration = {
	name: "backfill-team-scoped-data",
	version: 4,
	async up(db: Db): Promise<void> {
		console.log("  Backfilling teamId on projects, datasets, benchmarks, projects …");
		const stats = await backfillTeamScopedData(db);
		console.log(`  ✓ Orgs processed: ${stats.orgsProcessed}`);
		if (stats.generalTeamsCreated > 0) {
			console.log(`  ✓ General teams created: ${stats.generalTeamsCreated}`);
		}
		if (stats.orgAdminTeamMembershipsAdded > 0) {
			console.log(
				`  ✓ Org admin team memberships added: ${stats.orgAdminTeamMembershipsAdded}`,
			);
		}
		if (stats.orgMemberTeamMembershipsAdded > 0) {
			console.log(
				`  ✓ Org member team memberships added: ${stats.orgMemberTeamMembershipsAdded}`,
			);
		}
		console.log(`  ✓ Projects updated: ${stats.projectsUpdated}`);
		if (stats.projectsVisibilityUpdated > 0) {
			console.log(
				`  ✓ Scenario project visibility org→team: ${stats.projectsVisibilityUpdated}`,
			);
		}
		console.log(`  ✓ Datasets updated: ${stats.datasetsUpdated}`);
		console.log(`  ✓ Benchmarks updated: ${stats.benchmarksUpdated}`);
		console.log(`  ✓ Projects updated: ${stats.projectsUpdated}`);
	},
};
