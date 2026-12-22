import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { MEMBERSHIP_STATUS } from "./modules/membership/membership.schema";
import { getPermissionsForUserInOrg } from "./middleware/rbac";
import type { AccessibleTeam } from "./team-context";
import { resolveTeamContext } from "./team-context";
import { asyncLocalStorage, bindRequestIdentity } from "./request-context";
import { chooseOrgMembership } from "./modules/organization/org-suspension";

/** Only active memberships grant access. Missing status is treated as active. */
const ACTIVE_MEMBERSHIP_FILTER = {
	$or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }],
};
/** Cookie name for superadmin "assume org" (session-only, no DB change). */
export const ASSUMED_ORG_COOKIE_NAME = "wisestack_assumed_org_id";

/** One org in the user's settings summary: org-level role + team memberships. */
export interface SettingsOrgSummary {
	orgId: string;
	orgName: string;
	/** Role at org level (null if user only has team memberships in this org). */
	orgRole: string | null;
	teams: { teamId: string; teamName: string; roleName: string }[];
}

/** Full summary for the settings page: user info + all orgs/teams/roles. */
export interface SettingsUserSummary {
	user: {
		id: string;
		name: string | null;
		email: string | null;
		image: string | null;
	};
	/** Role name in the current org context (from ctx). */
	currentRoleName: string | null;
	organizations: SettingsOrgSummary[];
}

export interface AppUserContext {
	/** User has the superadmin role (system-wide, no org). */
	isSuperadmin: boolean;
	/** Membership for the current org (null if superadmin with no org context). */
	membership: { organizationId: ObjectId; roleId: ObjectId; teamId?: ObjectId | null } | null;
	/** Current org ID as string (undefined for superadmin with no org). */
	orgId: string | undefined;
	/** Current org name (undefined for superadmin with no org). */
	orgName: string | undefined;
	/** True when superadmin is viewing/acting as another org (assumed org). No DB change. */
	assumedOrg?: boolean;
	/** Permission keys for the current org (undefined when no org or superadmin without org). Used for UI visibility. */
	permissionKeys?: string[];
	/** Teams the user may switch to in the current org. */
	accessibleTeams?: AccessibleTeam[];
	/** Active team for workflow scoping (from cookie or auto-default). */
	activeTeamId?: string;
	activeTeamName?: string;
	/** True when user must pick a team before using workflow screens. */
	needsTeamSelection?: boolean;
	/** Role slug in the current org/team context (e.g. org_admin, team_member). */
	currentRoleName?: string;
	/** The current org is suspended (every org the user belongs to is). */
	orgSuspended?: boolean;
}

function getAssumedOrgIdFromRequest(request: Request | undefined): string | undefined {
	if (!request) return undefined;
	const cookie = request.headers.get("cookie");
	if (!cookie) return undefined;
	const match = cookie.match(new RegExp(`${ASSUMED_ORG_COOKIE_NAME}=([^;]+)`));
	return match?.[1]?.trim() || undefined;
}

type AppUserContextBase = Omit<AppUserContext, "currentRoleName">;

async function resolveCurrentRoleName(
	db: Db,
	userId: ObjectId,
	ctx: AppUserContextBase,
): Promise<string | undefined> {
	if (ctx.isSuperadmin && !ctx.orgId) {
		return "superadmin";
	}
	if (!ctx.orgId) return undefined;

	const orgOid = new ObjectId(ctx.orgId);
	const membershipsCollection = db.collection("memberships");
	const rolesCollection = db.collection("roles");

	let membership: { roleId: ObjectId } | null = null;

	if (ctx.activeTeamId && ObjectId.isValid(ctx.activeTeamId)) {
		const teamMembership = await membershipsCollection.findOne({
			userId,
			organizationId: orgOid,
			teamId: new ObjectId(ctx.activeTeamId),
			...ACTIVE_MEMBERSHIP_FILTER,
		});
		if (teamMembership?.roleId instanceof ObjectId) {
			membership = { roleId: teamMembership.roleId };
		}
	}

	if (!membership) {
		const orgLevelMembership = await membershipsCollection.findOne({
			userId,
			organizationId: orgOid,
			teamId: null,
			...ACTIVE_MEMBERSHIP_FILTER,
		});
		if (orgLevelMembership?.roleId instanceof ObjectId) {
			membership = { roleId: orgLevelMembership.roleId };
		}
	}

	if (!membership && ctx.membership?.roleId) {
		membership = { roleId: ctx.membership.roleId };
	}

	if (!membership) return undefined;

	const role = await rolesCollection.findOne({ _id: membership.roleId }, { projection: { name: 1 } });
	return (role?.name as string) ?? undefined;
}

async function withCurrentRoleName(
	db: Db,
	userId: ObjectId,
	ctx: AppUserContextBase,
): Promise<AppUserContext> {
	// Pages read the session themselves and have no organization in their address, so name both for the logs.
	const known = asyncLocalStorage.getStore();
	bindRequestIdentity({ userId: known?.userId ?? userId.toString(), orgId: known?.orgId ?? ctx.orgId });
	const currentRoleName = await resolveCurrentRoleName(db, userId, ctx);
	return { ...ctx, currentRoleName };
}

/**
 * Resolve app context for a logged-in user: superadmin vs org member, current org.
 * Call after confirming session exists.
 * For superadmin, optional request allows reading "assume org" cookie to view/act as another org (no DB change).
 */
export async function getAppUserContext(
	db: Db,
	session: { user: { id: string } },
	options?: { request?: Request },
): Promise<AppUserContext> {
	// Session user id may be string (Better Auth) or ObjectId; normalize for query
	const userId =
		typeof session.user.id === "string"
			? new ObjectId(session.user.id)
			: (session.user.id as unknown as ObjectId);
	const rolesCollection = db.collection("roles");
	const membershipsCollection = db.collection("memberships");

	const superadminRole = await rolesCollection.findOne({ name: "superadmin" });
	const superadminMembership = superadminRole
		? await membershipsCollection.findOne({
				userId,
				roleId: superadminRole._id,
			})
		: null;
	const isSuperadmin = !!superadminMembership;

	// Superadmin can assume another org via cookie (no DB change)
	const assumedOrgIdRaw = getAssumedOrgIdFromRequest(options?.request);
	if (isSuperadmin && assumedOrgIdRaw && ObjectId.isValid(assumedOrgIdRaw)) {
		const assumedOrgOid = new ObjectId(assumedOrgIdRaw);
		const org = await db.collection("organizations").findOne({ _id: assumedOrgOid });
		if (org) {
			const orgAdminRole = await rolesCollection.findOne({ name: "org_admin" });
			const permissionKeys = await getPermissionsForUserInOrg(db, session.user.id, assumedOrgOid.toString());
			const teamCtx = await resolveTeamContext(db, assumedOrgOid, userId, options?.request);
			return withCurrentRoleName(db, userId, {
				isSuperadmin: true,
				membership: {
					organizationId: assumedOrgOid,
					roleId: orgAdminRole?._id ?? superadminRole!._id,
					teamId: null,
				},
				orgId: assumedOrgOid.toString(),
				orgName: (org.name as string) ?? undefined,
				assumedOrg: true,
				permissionKeys,
				accessibleTeams: teamCtx.accessibleTeams,
				activeTeamId: teamCtx.activeTeamId,
				activeTeamName: teamCtx.activeTeamName,
				needsTeamSelection: teamCtx.needsTeamSelection,
			});
		}
	}

	const chosen = await chooseOrgMembership(db, userId);
	const orgMembership = chosen?.membership ?? null;

	if (isSuperadmin && !orgMembership) {
		return withCurrentRoleName(db, userId, {
			isSuperadmin: true,
			membership: null,
			orgId: undefined,
			orgName: undefined,
		});
	}

	if (!orgMembership?.organizationId) {
		return withCurrentRoleName(db, userId, {
			isSuperadmin: false,
			membership: null,
			orgId: undefined,
			orgName: undefined,
		});
	}

	const org = await db
		.collection("organizations")
		.findOne({ _id: orgMembership.organizationId });

	const permissionKeys = await getPermissionsForUserInOrg(
		db,
		session.user.id,
		orgMembership.organizationId.toString(),
	);

	const teamCtx = await resolveTeamContext(
		db,
		orgMembership.organizationId,
		userId,
		options?.request,
	);

	return withCurrentRoleName(db, userId, {
		isSuperadmin,
		membership: {
			organizationId: orgMembership.organizationId,
			roleId: orgMembership.roleId,
			teamId: orgMembership.teamId ?? null,
		},
		orgId: orgMembership.organizationId.toString(),
		orgName: (org?.name as string) ?? undefined,
		permissionKeys,
		accessibleTeams: teamCtx.accessibleTeams,
		activeTeamId: teamCtx.activeTeamId,
		activeTeamName: teamCtx.activeTeamName,
		needsTeamSelection: teamCtx.needsTeamSelection,
		orgSuspended: chosen?.suspended ?? false,
	});
}

/**
 * Load full user summary for the settings page: user profile plus all organizations,
 * teams, and roles the user belongs to. Call after getAppUserContext.
 */
export async function getSettingsUserSummary(
	db: Db,
	session: { user: { id: string; name?: string | null; email?: string | null; image?: string | null } },
	options?: { currentRoleId?: ObjectId },
): Promise<SettingsUserSummary> {
	const userId =
		typeof session.user.id === "string"
			? new ObjectId(session.user.id)
			: (session.user.id as unknown as ObjectId);

	const memberships = await db
		.collection("memberships")
		.aggregate<{
			organizationId: ObjectId;
			teamId: ObjectId | null;
			roleId: ObjectId;
			_orgName?: string;
			_teamName?: string;
			_roleName?: string;
		}>([
			{
				$match: {
					userId,
					organizationId: { $exists: true, $ne: null },
					...ACTIVE_MEMBERSHIP_FILTER,
				},
			},
			{
				$lookup: {
					from: "organizations",
					localField: "organizationId",
					foreignField: "_id",
					as: "_org",
				},
			},
			{
				$lookup: {
					from: "teams",
					localField: "teamId",
					foreignField: "_id",
					as: "_team",
				},
			},
			{
				$lookup: {
					from: "roles",
					localField: "roleId",
					foreignField: "_id",
					as: "_role",
				},
			},
			{
				$addFields: {
					_orgName: { $arrayElemAt: ["$_org.name", 0] },
					_teamName: { $arrayElemAt: ["$_team.name", 0] },
					_roleName: { $arrayElemAt: ["$_role.name", 0] },
				},
			},
			{ $project: { organizationId: 1, teamId: 1, roleId: 1, _orgName: 1, _teamName: 1, _roleName: 1 } },
		])
		.toArray();

	const orgMap = new Map<
		string,
		{ orgId: string; orgName: string; orgRole: string | null; teams: { teamId: string; teamName: string; roleName: string }[] }
	>();

	for (const m of memberships) {
		if (m.organizationId == null) continue;
		const orgId = m.organizationId.toString();
		const orgName = (m._orgName as string) ?? "—";
		const roleName = (m._roleName as string) ?? "—";

		if (!orgMap.has(orgId)) {
			orgMap.set(orgId, { orgId, orgName, orgRole: null, teams: [] });
		}
		const entry = orgMap.get(orgId)!;
		if (m.teamId == null) {
			entry.orgRole = roleName;
		} else {
			entry.teams.push({
				teamId: m.teamId.toString(),
				teamName: (m._teamName as string) ?? "—",
				roleName,
			});
		}
	}

	const organizations: SettingsOrgSummary[] = Array.from(orgMap.values()).sort((a, b) =>
		a.orgName.localeCompare(b.orgName),
	);

	let currentRoleName: string | null = null;
	if (options?.currentRoleId) {
		const role = await db.collection("roles").findOne({ _id: options.currentRoleId }, { projection: { name: 1 } });
		currentRoleName = (role?.name as string) ?? null;
	}

	return {
		user: {
			id: session.user.id,
			name: session.user.name ?? null,
			email: session.user.email ?? null,
			image: session.user.image ?? null,
		},
		currentRoleName,
		organizations,
	};
}

/**
 * True only when the user is the sole member in every organization they belong to.
 * Used to show "Delete account" only to self-signup org owners with no other members.
 */
export async function canDeleteOwnAccount(
	db: Db,
	userId: string | ObjectId,
): Promise<boolean> {
	const userOid = typeof userId === "string" ? new ObjectId(userId) : userId;
	const membershipsCollection = db.collection("memberships");

	const activeMemberships = await membershipsCollection
		.find({
			userId: userOid,
			...ACTIVE_MEMBERSHIP_FILTER,
			organizationId: { $exists: true, $ne: null },
		})
		.toArray();

	const orgIds = [
		...new Set(
			activeMemberships
				.map((m) => (m as { organizationId?: ObjectId }).organizationId)
				.filter((id): id is ObjectId => id != null),
		),
	];

	if (orgIds.length === 0) return false;

	for (const orgId of orgIds) {
		const count = await membershipsCollection.countDocuments({
			organizationId: orgId,
			...ACTIVE_MEMBERSHIP_FILTER,
		});
		if (count !== 1) return false;
	}
	return true;
}
