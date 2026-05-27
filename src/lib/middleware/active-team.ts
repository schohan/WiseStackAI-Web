import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { resolveTeamContext } from "../team-context";

function errorResponse(error: string, code: string, status: number): Response {
	return new Response(JSON.stringify({ error, code }), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

/**
 * Resolve the active team for API routes from cookie/context.
 * Returns ObjectId or an error Response (400 NO_ACTIVE_TEAM, 403 TEAM_MISMATCH).
 */
export async function requireActiveTeamId(
	db: Db,
	request: Request,
	orgId: ObjectId,
	userId: string | ObjectId,
): Promise<ObjectId | Response> {
	const userOid = typeof userId === "string" ? new ObjectId(userId) : userId;
	const ctx = await resolveTeamContext(db, orgId, userOid, request);

	if (ctx.needsTeamSelection || !ctx.activeTeamId) {
		return errorResponse(
			"Select a team before continuing",
			"NO_ACTIVE_TEAM",
			400,
		);
	}

	return new ObjectId(ctx.activeTeamId);
}

/**
 * Resolve team for list/create. Always uses the user's active team; optional explicit
 * teamId must match (legacy clients passing teamId in body/query).
 */
export async function resolveTeamIdForRequest(
	db: Db,
	request: Request,
	orgId: ObjectId,
	userId: string | ObjectId,
	explicitTeamId?: string | null,
): Promise<ObjectId | Response> {
	const active = await requireActiveTeamId(db, request, orgId, userId);
	if (active instanceof Response) return active;

	if (
		explicitTeamId &&
		ObjectId.isValid(explicitTeamId) &&
		explicitTeamId !== active.toString()
	) {
		return errorResponse(
			"teamId must match your active team",
			"TEAM_MISMATCH",
			403,
		);
	}

	return active;
}
