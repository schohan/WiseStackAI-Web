import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
	requireAuth,
	requirePermission,
	resolveTenantContext,
} from "../../../../../../lib/middleware";
import { getDriftAccess } from "../../../../../../lib/modules/drift/drift-access";
import { DriftRepository } from "../../../../../../lib/modules/drift/drift.repository";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

export async function GET({ params, request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;

	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;

	const permCheck = await requirePermission(
		db,
		session.user.id,
		orgId,
		"preset.read",
	);
	if (permCheck instanceof Response) return permCheck;

	const access = await getDriftAccess(db, orgId);
	if (!access.canConfigureWatch) {
		return jsonResponse({ alerts: [], access });
	}

	const url = new URL(request.url);
	const limitParam = url.searchParams.get("limit");
	const limit = limitParam ? Math.min(Math.max(Number(limitParam), 1), 20) : 5;

	const repo = new DriftRepository(db, orgId);
	const alerts = await repo.listRecentAlerts(limit);

	return jsonResponse({ alerts, access });
}
