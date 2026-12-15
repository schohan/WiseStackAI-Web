import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
	requireAuth,
	requirePermission,
	resolveTenantContext,
} from "../../../../../../lib/middleware";
import { getDriftAccess } from "../../../../../../lib/features/drift/workflows/watch/drift-access";
import { DriftRepository } from "../../../../../../lib/features/drift/workflows/watch/drift.repository";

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
		"drift.view",
	);
	if (permCheck instanceof Response) return permCheck;

	const access = await getDriftAccess(db, orgId);
	if (!access.featureEnabled) {
		return jsonResponse({ error: "Drift monitoring is not enabled", code: "FEATURE_DISABLED" }, 403);
	}

	const url = new URL(request.url);
	const limitParam = url.searchParams.get("limit");
	const limit = limitParam ? Math.min(Math.max(Number(limitParam), 1), 20) : 5;

	const repo = new DriftRepository(db, orgId);
	const status = url.searchParams.get("status");
	const type = url.searchParams.get("type");
	const alerts = status || type
		? await repo.listAlerts({
				status: status as import("../../../../../../lib/features/drift/workflows/watch/drift.schema").DriftAlertStatus,
				type: type as import("../../../../../../lib/features/drift/workflows/watch/drift.schema").DriftAlertType,
				limit,
			})
		: await repo.listRecentAlerts(limit);

	return jsonResponse({ alerts, access });
}
