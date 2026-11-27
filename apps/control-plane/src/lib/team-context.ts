import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { MEMBERSHIP_STATUS } from "./modules/membership/membership.schema";

/** HttpOnly cookie storing the active team ObjectId string for workflow scoping. */
export const ACTIVE_TEAM_COOKIE_NAME = "wisestack_active_team_id";

/** Cookie for superadmin assume-org (duplicated here to avoid circular import with app-user-context). */
const ASSUMED_ORG_COOKIE_NAME = "wisestack_assumed_org_id";

const ACTIVE_MEMBERSHIP_FILTER = {
	$or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }],
};

export interface AccessibleTeam {
	id: string;
	name: string;
}

export interface ResolvedTeamContext {
	accessibleTeams: AccessibleTeam[];
	activeTeamId: string | undefined;
	activeTeamName: string | undefined;
	/** User must pick a team before using workflow screens. */
	needsTeamSelection: boolean;
}

function getCookieValue(request: Request | undefined, name: string): string | undefined {
	if (!request) return undefined;
	const cookie = request.headers.get("cookie");
	if (!cookie) return undefined;
	const match = cookie.match(new RegExp(`${name}=([^;]+)`));
	return match?.[1]?.trim() || undefined;
}

export function getActiveTeamIdFromRequest(request: Request | undefined): string | undefined {
	const raw = getCookieValue(request, ACTIVE_TEAM_COOKIE_NAME);
	if (!raw || !ObjectId.isValid(raw)) return undefined;
	return raw;
}

function getAssumedOrgIdFromRequest(request: Request | undefined): string | undefined {
	const raw = getCookieValue(request, ASSUMED_ORG_COOKIE_NAME);
	if (!raw || !ObjectId.isValid(raw)) return undefined;
	return raw;
}

/** Routes where org admins may work without an active team (org-level admin). */
export function isTeamContextExemptPath(pathname: string): boolean {
	if (pathname.startsWith("/app/admin")) return true;
	if (pathname === "/app/teams" || pathname.startsWith("/app/teams/")) return true;
	if (pathname === "/app/settings" || pathname.startsWith("/app/settings/")) return true;
	if (pathname === "/app/members" || pathname.startsWith("/app/members/")) return true;
	if (pathname === "/app/planning" || pathname.startsWith("/app/planning/")) return true;
	if (pathname === "/app/onboarding" || pathname.startsWith("/app/onboarding/")) return true;
	if (pathname === "/app/no-access") return true;
	return false;
}

export async function userIsOrgAdmin(
	db: Db,
	userId: ObjectId,
	orgId: ObjectId,
): Promise<boolean> {
	const orgAdminRole = await db.collection("roles").findOne({ name: "org_admin" });
	if (!orgAdminRole) return false;
	const membership = await db.collection("memberships").findOne({
		userId,
		organizationId: orgId,
		teamId: null,
		roleId: orgAdminRole._id,
		...ACTIVE_MEMBERSHIP_FILTER,
	});
	return !!membership;
}

async function userIsSuperadmin(db: Db, userId: ObjectId): Promise<boolean> {
	const superadminRole = await db.collection("roles").findOne({ name: "superadmin" });
	if (!superadminRole) return false;
	const membership = await db.collection("memberships").findOne({
		userId,
		roleId: superadminRole._id,
	});
	return !!membership;
}

/** Org admins and superadmins assuming this org see all teams without team membership. */
export async function userHasOrgWideTeamAccess(
	db: Db,
	orgId: ObjectId,
	userId: ObjectId,
	request?: Request,
): Promise<boolean> {
	if (await userIsOrgAdmin(db, userId, orgId)) return true;

	const assumedOrgId = getAssumedOrgIdFromRequest(request);
	if (assumedOrgId === orgId.toString() && (await userIsSuperadmin(db, userId))) {
		return true;
	}

	return false;
}

async function listAllOrgTeams(db: Db, orgId: ObjectId): Promise<AccessibleTeam[]> {
	const teams = await db
		.collection("teams")
		.find({ organizationId: orgId })
		.project({ name: 1 })
		.sort({ name: 1 })
		.toArray();
	return teams.map((t) => ({
		id: t._id.toString(),
		name: (t.name as string) ?? "Team",
	}));
}

export async function getAccessibleTeams(
	db: Db,
	orgId: ObjectId,
	userId: ObjectId,
	request?: Request,
): Promise<AccessibleTeam[]> {
	if (await userHasOrgWideTeamAccess(db, orgId, userId, request)) {
		return listAllOrgTeams(db, orgId);
	}

	const memberships = await db
		.collection("memberships")
		.find({
			userId,
			organizationId: orgId,
			teamId: { $ne: null },
			...ACTIVE_MEMBERSHIP_FILTER,
		})
		.toArray();

	if (memberships.length === 0) return [];

	const teamIds = memberships.map((m) => m.teamId as ObjectId);
	const teams = await db
		.collection("teams")
		.find({ _id: { $in: teamIds }, organizationId: orgId })
		.project({ name: 1 })
		.sort({ name: 1 })
		.toArray();

	return teams.map((t) => ({
		id: t._id.toString(),
		name: (t.name as string) ?? "Team",
	}));
}

async function findDefaultTeamId(
	db: Db,
	orgId: ObjectId,
	accessible: AccessibleTeam[],
): Promise<string | undefined> {
	if (accessible.length === 1) return accessible[0].id;

	const general = await db.collection("teams").findOne({
		organizationId: orgId,
		name: { $regex: /^general$/i },
	});
	if (general) {
		const id = general._id.toString();
		if (accessible.some((t) => t.id === id)) return id;
	}

	return undefined;
}

export async function resolveTeamContext(
	db: Db,
	orgId: ObjectId,
	userId: ObjectId,
	request?: Request,
): Promise<ResolvedTeamContext> {
	const accessibleTeams = await getAccessibleTeams(db, orgId, userId, request);

	if (accessibleTeams.length === 0) {
		return {
			accessibleTeams: [],
			activeTeamId: undefined,
			activeTeamName: undefined,
			needsTeamSelection: true,
		};
	}

	const cookieTeamId = getActiveTeamIdFromRequest(request);
	const cookieMatch = cookieTeamId
		? accessibleTeams.find((t) => t.id === cookieTeamId)
		: undefined;

	if (cookieMatch) {
		return {
			accessibleTeams,
			activeTeamId: cookieMatch.id,
			activeTeamName: cookieMatch.name,
			needsTeamSelection: false,
		};
	}

	const autoTeamId = await findDefaultTeamId(db, orgId, accessibleTeams);
	if (autoTeamId) {
		const team = accessibleTeams.find((t) => t.id === autoTeamId)!;
		return {
			accessibleTeams,
			activeTeamId: team.id,
			activeTeamName: team.name,
			needsTeamSelection: false,
		};
	}

	return {
		accessibleTeams,
		activeTeamId: undefined,
		activeTeamName: undefined,
		needsTeamSelection: accessibleTeams.length > 1,
	};
}

export async function userCanAccessTeam(
	db: Db,
	orgId: ObjectId,
	userId: ObjectId,
	teamId: ObjectId,
	request?: Request,
): Promise<boolean> {
	const accessible = await getAccessibleTeams(db, orgId, userId, request);
	return accessible.some((t) => t.id === teamId.toString());
}

export function buildActiveTeamSetCookie(teamId: string): string {
	const maxAge = 30 * 24 * 60 * 60;
	return `${ACTIVE_TEAM_COOKIE_NAME}=${teamId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function buildActiveTeamClearCookie(): string {
	return `${ACTIVE_TEAM_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
