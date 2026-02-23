import type { Db } from "mongodb";
import { ObjectId } from "mongodb";

/** Cookie name for superadmin "assume org" (session-only, no DB change). */
export const ASSUMED_ORG_COOKIE_NAME = "wisestack_assumed_org_id";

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
}

function getAssumedOrgIdFromRequest(request: Request | undefined): string | undefined {
	if (!request) return undefined;
	const cookie = request.headers.get("cookie");
	if (!cookie) return undefined;
	const match = cookie.match(new RegExp(`${ASSUMED_ORG_COOKIE_NAME}=([^;]+)`));
	return match?.[1]?.trim() || undefined;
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
			return {
				isSuperadmin: true,
				membership: {
					organizationId: assumedOrgOid,
					roleId: orgAdminRole?._id ?? superadminRole!._id,
					teamId: null,
				},
				orgId: assumedOrgOid.toString(),
				orgName: (org.name as string) ?? undefined,
				assumedOrg: true,
			};
		}
	}

	// Org membership: any membership with an organizationId
	let orgMembership = await membershipsCollection.findOne({
		userId,
		organizationId: { $exists: true, $ne: null },
	});
	// Fallback: some memberships may have been created with the field omitted; find by userId and use if it has org
	if (!orgMembership) {
		const anyMembership = await membershipsCollection.findOne({ userId });
		if (anyMembership?.organizationId != null) {
			orgMembership = anyMembership;
		}
	}

	if (isSuperadmin && !orgMembership) {
		return {
			isSuperadmin: true,
			membership: null,
			orgId: undefined,
			orgName: undefined,
		};
	}

	if (!orgMembership?.organizationId) {
		return {
			isSuperadmin: false,
			membership: null,
			orgId: undefined,
			orgName: undefined,
		};
	}

	const org = await db
		.collection("organizations")
		.findOne({ _id: orgMembership.organizationId });

	return {
		isSuperadmin,
		membership: {
			organizationId: orgMembership.organizationId,
			roleId: orgMembership.roleId,
			teamId: orgMembership.teamId ?? null,
		},
		orgId: orgMembership.organizationId.toString(),
		orgName: (org?.name as string) ?? undefined,
	};
}
