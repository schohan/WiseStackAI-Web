import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { MEMBERSHIP_STATUS } from "./modules/membership/membership.schema";

/** HttpOnly cookie storing the active team ObjectId string for workflow scoping. */
export const ACTIVE_TEAM_COOKIE_NAME = "wisestack_active_team_id";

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

export function getActiveTeamIdFromRequest(request: Request | undefined): string | undefined {
	if (!request) return undefined;
	const cookie = request.headers.get("cookie");
	if (!cookie) return undefined;
	const match = cookie.match(new RegExp(`${ACTIVE_TEAM_COOKIE_NAME}=([^;]+)`));
	const raw = match?.[1]?.trim();
	if (!raw || !ObjectId.isValid(raw)) return undefined;
	return raw;
}

/** Routes where org admins may work without an active team (org-level admin). */
export function isTeamContextExemptPath(pathname: string): boolean {
	if (pathname.startsWith("/app/admin")) return true;
	if (pathname === "/app/teams" || pathname.startsWith("/app/teams/")) return true;
	if (pathname === "/app/settings" || pathname.startsWith("/app/settings/")) return true;
	if (pathname === "/app/members" || pathname.startsWith("/app/members/")) return true;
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

export async function getAccessibleTeams(
	db: Db,
	orgId: ObjectId,
	userId: ObjectId,
): Promise<AccessibleTeam[]> {
	const isOrgAdmin = await userIsOrgAdmin(db, userId, orgId);

	if (isOrgAdmin) {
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
	const accessibleTeams = await getAccessibleTeams(db, orgId, userId);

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
): Promise<boolean> {
	const accessible = await getAccessibleTeams(db, orgId, userId);
	return accessible.some((t) => t.id === teamId.toString());
}

export function buildActiveTeamSetCookie(teamId: string): string {
	const maxAge = 30 * 24 * 60 * 60;
	return `${ACTIVE_TEAM_COOKIE_NAME}=${teamId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function buildActiveTeamClearCookie(): string {
	return `${ACTIVE_TEAM_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
