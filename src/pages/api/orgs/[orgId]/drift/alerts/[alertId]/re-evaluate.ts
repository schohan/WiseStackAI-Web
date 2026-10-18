import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../../lib/middleware";
import { DriftService } from "../../../../../../../lib/features/drift/workflows/watch/drift.service";
import { getDriftAccess } from "../../../../../../../lib/features/drift/workflows/watch/drift-access";

export const prerender = false;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

export async function POST({ params, request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;
	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;
	const permission = await requirePermission(db, session.user.id, orgId, "evaluation.run");
	if (permission instanceof Response) return permission;
	const driftPermission = await requirePermission(db, session.user.id, orgId, "drift.configure");
	if (driftPermission instanceof Response) return driftPermission;
	if (!(await getDriftAccess(db, orgId)).featureEnabled) {
		return json({ error: "Drift monitoring is not enabled", code: "FEATURE_DISABLED" }, 403);
	}
	if (!params.alertId || !ObjectId.isValid(params.alertId)) {
		return json({ error: "Invalid alert ID", code: "VALIDATION_ERROR" }, 400);
	}
	try {
		const result = await new DriftService(db, orgId).triggerReEvaluation(
			new ObjectId(params.alertId),
			{ actorId: new ObjectId(session.user.id), headers: request.headers },
		);
		return json(result, result.evaluation ? 201 : 200);
	} catch (err) {
		const message = err instanceof Error ? err.message : "Failed to start re-evaluation";
		return json({ error: message, code: message.includes("not found") ? "NOT_FOUND" : "VALIDATION_ERROR" }, message.includes("not found") ? 404 : 400);
	}
}
