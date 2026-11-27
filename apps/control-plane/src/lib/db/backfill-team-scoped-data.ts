import type { Db, ObjectId } from "mongodb";
import { MEMBERSHIP_STATUS } from "../modules/membership/membership.schema.js";

export const MISSING_TEAM_ID_FILTER = {
	$or: [{ teamId: null }, { teamId: { $exists: false } }],
};

export interface BackfillTeamStats {
	orgsProcessed: number;
	generalTeamsCreated: number;
	orgAdminTeamMembershipsAdded: number;
	orgMemberTeamMembershipsAdded: number;
	presetsUpdated: number;
	presetsVisibilityUpdated: number;
	datasetsUpdated: number;
	evaluationsUpdated: number;
	projectsUpdated: number;
}

function teamRoleForOrgRole(orgRoleName: string): string | null {
	if (orgRoleName === "org_admin") return "team_admin";
	if (orgRoleName === "org_member" || orgRoleName === "viewer") return "team_member";
	return null;
}

/**
 * Ensure an org-level member can access workflow screens via the default General team.
 * No-op when the user already has any team membership in the org.
 */
export async function ensureDefaultTeamMembership(
	db: Db,
	orgId: ObjectId,
	userId: ObjectId,
	orgRoleName: string,
): Promise<boolean> {
	const teamRoleName = teamRoleForOrgRole(orgRoleName);
	if (!teamRoleName) return false;

	const { teamId: generalTeamId } = await ensureGeneralTeam(db, orgId);

	const anyTeamMembership = await db.collection("memberships").findOne({
		userId,
		organizationId: orgId,
		teamId: { $ne: null },
	});
	if (anyTeamMembership) return false;

	const existingOnGeneral = await db.collection("memberships").findOne({
		userId,
		organizationId: orgId,
		teamId: generalTeamId,
	});
	if (existingOnGeneral) return false;

	const teamRole = await db.collection("roles").findOne({ name: teamRoleName });
	if (!teamRole) return false;

	const now = new Date();
	await db.collection("memberships").insertOne({
		userId,
		organizationId: orgId,
		teamId: generalTeamId,
		roleId: teamRole._id,
		status: MEMBERSHIP_STATUS.active,
		createdAt: now,
		updatedAt: now,
	});
	return true;
}

/** Find the default General team for an org, or null if none exists. */
export async function findGeneralTeamId(
	db: Db,
	orgId: ObjectId,
): Promise<ObjectId | null> {
	const bySlug = await db.collection("teams").findOne({
		organizationId: orgId,
		slug: "general",
	});
	if (bySlug?._id) return bySlug._id as ObjectId;

	const byName = await db.collection("teams").findOne({
		organizationId: orgId,
		name: { $regex: /^general$/i },
	});
	if (byName?._id) return byName._id as ObjectId;

	const fallback = await db
		.collection("teams")
		.find({ organizationId: orgId })
		.sort({ name: 1 })
		.limit(1)
		.next();
	return fallback?._id ? (fallback._id as ObjectId) : null;
}

async function resolveCreatedByForOrg(db: Db, orgId: ObjectId): Promise<ObjectId> {
	const org = await db.collection("organizations").findOne(
		{ _id: orgId },
		{ projection: { ownerId: 1 } },
	);
	if (org?.ownerId) return org.ownerId as ObjectId;

	const orgAdminRole = await db.collection("roles").findOne({ name: "org_admin" });
	if (orgAdminRole) {
		const orgAdmin = await db.collection("memberships").findOne({
			organizationId: orgId,
			teamId: null,
			roleId: orgAdminRole._id,
		});
		if (orgAdmin?.userId) return orgAdmin.userId as ObjectId;
	}

	const anyMember = await db.collection("memberships").findOne({ organizationId: orgId });
	if (anyMember?.userId) return anyMember.userId as ObjectId;

	return orgId;
}

export async function ensureGeneralTeam(
	db: Db,
	orgId: ObjectId,
): Promise<{ teamId: ObjectId; created: boolean }> {
	const existing = await findGeneralTeamId(db, orgId);
	if (existing) return { teamId: existing, created: false };

	const now = new Date();
	const createdBy = await resolveCreatedByForOrg(db, orgId);
	const result = await db.collection("teams").insertOne({
		organizationId: orgId,
		name: "General",
		slug: "general",
		description: "Default team",
		createdBy,
		createdAt: now,
		updatedAt: now,
	});
	return { teamId: result.insertedId, created: true };
}

/** Give org-level admins a team_admin membership on General when missing (preset.create fix). */
export async function ensureOrgAdminsOnGeneralTeam(
	db: Db,
	orgId: ObjectId,
	generalTeamId: ObjectId,
): Promise<number> {
	const orgAdminRole = await db.collection("roles").findOne({ name: "org_admin" });
	const teamAdminRole = await db.collection("roles").findOne({ name: "team_admin" });
	if (!orgAdminRole || !teamAdminRole) return 0;

	const orgAdmins = await db
		.collection("memberships")
		.find({
			organizationId: orgId,
			teamId: null,
			roleId: orgAdminRole._id,
		})
		.toArray();

	let added = 0;
	const now = new Date();

	for (const membership of orgAdmins) {
		const userId = membership.userId as ObjectId;
		const existingTeamMembership = await db.collection("memberships").findOne({
			userId,
			organizationId: orgId,
			teamId: generalTeamId,
		});
		if (existingTeamMembership) continue;

		await db.collection("memberships").insertOne({
			userId,
			organizationId: orgId,
			teamId: generalTeamId,
			roleId: teamAdminRole._id,
			createdAt: now,
			updatedAt: now,
		});
		added += 1;
	}

	return added;
}

/** Give org-level members/viewers a team_member membership on General when missing. */
export async function ensureOrgMembersOnGeneralTeam(
	db: Db,
	orgId: ObjectId,
	generalTeamId: ObjectId,
): Promise<number> {
	const teamMemberRole = await db.collection("roles").findOne({ name: "team_member" });
	if (!teamMemberRole) return 0;

	const orgLevelRoles = await db
		.collection("roles")
		.find({ name: { $in: ["org_member", "viewer"] } })
		.toArray();
	if (orgLevelRoles.length === 0) return 0;

	const orgLevelRoleIds = orgLevelRoles.map((r) => r._id);
	const orgMembers = await db
		.collection("memberships")
		.find({
			organizationId: orgId,
			teamId: null,
			roleId: { $in: orgLevelRoleIds },
		})
		.toArray();

	let added = 0;
	const now = new Date();

	for (const membership of orgMembers) {
		const userId = membership.userId as ObjectId;
		const anyTeamMembership = await db.collection("memberships").findOne({
			userId,
			organizationId: orgId,
			teamId: { $ne: null },
		});
		if (anyTeamMembership) continue;

		const existingOnGeneral = await db.collection("memberships").findOne({
			userId,
			organizationId: orgId,
			teamId: generalTeamId,
		});
		if (existingOnGeneral) continue;

		await db.collection("memberships").insertOne({
			userId,
			organizationId: orgId,
			teamId: generalTeamId,
			roleId: teamMemberRole._id,
			status: MEMBERSHIP_STATUS.active,
			createdAt: now,
			updatedAt: now,
		});
		added += 1;
	}

	return added;
}

export async function backfillTeamScopedData(db: Db): Promise<BackfillTeamStats> {
	const stats: BackfillTeamStats = {
		orgsProcessed: 0,
		generalTeamsCreated: 0,
		orgAdminTeamMembershipsAdded: 0,
		orgMemberTeamMembershipsAdded: 0,
		presetsUpdated: 0,
		presetsVisibilityUpdated: 0,
		datasetsUpdated: 0,
		evaluationsUpdated: 0,
		projectsUpdated: 0,
	};

	const orgIds = await db.collection("organizations").distinct("_id");
	const now = new Date();

	for (const orgIdRaw of orgIds) {
		const orgId = orgIdRaw as ObjectId;
		stats.orgsProcessed += 1;

		const { teamId: generalTeamId, created } = await ensureGeneralTeam(db, orgId);
		if (created) stats.generalTeamsCreated += 1;

		stats.orgAdminTeamMembershipsAdded += await ensureOrgAdminsOnGeneralTeam(
			db,
			orgId,
			generalTeamId,
		);

		stats.orgMemberTeamMembershipsAdded += await ensureOrgMembersOnGeneralTeam(
			db,
			orgId,
			generalTeamId,
		);

		const presetResult = await db.collection("presets").updateMany(
			{
				organizationId: orgId,
				...MISSING_TEAM_ID_FILTER,
			},
			{ $set: { teamId: generalTeamId, updatedAt: now } },
		);
		stats.presetsUpdated += presetResult.modifiedCount;

		const visibilityResult = await db.collection("presets").updateMany(
			{
				organizationId: orgId,
				scenarioId: { $exists: true, $nin: [null, ""] },
				visibility: "org",
			},
			{ $set: { visibility: "team", updatedAt: now } },
		);
		stats.presetsVisibilityUpdated += visibilityResult.modifiedCount;

		const datasetResult = await db.collection("goldenDatasets").updateMany(
			{
				organizationId: orgId,
				...MISSING_TEAM_ID_FILTER,
			},
			{ $set: { teamId: generalTeamId, updatedAt: now } },
		);
		stats.datasetsUpdated += datasetResult.modifiedCount;

		const projectResult = await db.collection("projects").updateMany(
			{
				organizationId: orgId,
				...MISSING_TEAM_ID_FILTER,
			},
			{ $set: { teamId: generalTeamId, updatedAt: now } },
		);
		stats.projectsUpdated += projectResult.modifiedCount;

		const evaluations = await db
			.collection("evaluations")
			.find({
				organizationId: orgId,
				...MISSING_TEAM_ID_FILTER,
			})
			.project({ _id: 1, presetId: 1, datasetId: 1 })
			.toArray();

		for (const evaluation of evaluations) {
			let teamId: ObjectId = generalTeamId;

			if (evaluation.presetId) {
				const preset = await db.collection("presets").findOne(
					{ _id: evaluation.presetId },
					{ projection: { teamId: 1 } },
				);
				if (preset?.teamId) teamId = preset.teamId as ObjectId;
			} else if (evaluation.datasetId) {
				const dataset = await db.collection("goldenDatasets").findOne(
					{ _id: evaluation.datasetId },
					{ projection: { teamId: 1 } },
				);
				if (dataset?.teamId) teamId = dataset.teamId as ObjectId;
			}

			const result = await db.collection("evaluations").updateOne(
				{ _id: evaluation._id },
				{ $set: { teamId, updatedAt: now } },
			);
			if (result.modifiedCount > 0) stats.evaluationsUpdated += 1;
		}
	}

	return stats;
}
