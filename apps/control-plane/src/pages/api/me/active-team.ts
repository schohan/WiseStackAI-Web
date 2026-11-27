import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getAppUserContext } from "../../../lib/app-user-context";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth } from "../../../lib/middleware";
import {
	buildActiveTeamClearCookie,
	buildActiveTeamSetCookie,
	userCanAccessTeam,
} from "../../../lib/team-context";

export const prerender = false;

function jsonResponse(data: unknown, status: number, headers?: HeadersInit): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json", ...headers },
	});
}

/**
 * POST /api/me/active-team
 * Body: { teamId: string } to set active team, or { clear: true } to clear.
 */
export async function POST({ request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;

	const db = getMongoDb();
	const ctx = await getAppUserContext(db, session, { request });
	if (!ctx.orgId || !ctx.membership) {
		return jsonResponse({ error: "No organization context", code: "NO_ORG" }, 403);
	}

	let body: { teamId?: string; clear?: boolean };
	try {
		body = (await request.json()) as { teamId?: string; clear?: boolean };
	} catch {
		return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
	}

	if (body.clear) {
		return jsonResponse(
			{ ok: true, activeTeamId: null },
			200,
			{ "Set-Cookie": buildActiveTeamClearCookie() },
		);
	}

	const teamId = body.teamId;
	if (!teamId || typeof teamId !== "string" || !ObjectId.isValid(teamId)) {
		return jsonResponse({ error: "teamId must be a valid ObjectId", code: "VALIDATION_ERROR" }, 400);
	}

	const orgOid = new ObjectId(ctx.orgId);
	const userOid = new ObjectId(session.user.id);
	const teamOid = new ObjectId(teamId);

	const allowed = await userCanAccessTeam(db, orgOid, userOid, teamOid, request);
	if (!allowed) {
		return jsonResponse({ error: "Team not accessible", code: "FORBIDDEN_TEAM" }, 403);
	}

	const team = await db.collection("teams").findOne({ _id: teamOid, organizationId: orgOid });
	if (!team) {
		return jsonResponse({ error: "Team not found", code: "TEAM_NOT_FOUND" }, 404);
	}

	return jsonResponse(
		{ ok: true, activeTeamId: teamId, activeTeamName: team.name as string },
		200,
		{ "Set-Cookie": buildActiveTeamSetCookie(teamId) },
	);
}
