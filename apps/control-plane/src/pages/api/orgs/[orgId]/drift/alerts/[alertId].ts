import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { DriftRepository } from "../../../../../../lib/features/drift/workflows/watch/drift.repository";
import { DriftService } from "../../../../../../lib/features/drift/workflows/watch/drift.service";
import { getDriftAccess } from "../../../../../../lib/features/drift/workflows/watch/drift-access";

export const prerender = false;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function context(params: APIContext["params"], request: Request, permissionKey: "drift.view" | "drift.configure") {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;
	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;
	const permission = await requirePermission(db, session.user.id, orgId, permissionKey);
	if (permission instanceof Response) return permission;
	if (!(await getDriftAccess(db, orgId)).featureEnabled) {
		return json({ error: "Drift monitoring is not enabled", code: "FEATURE_DISABLED" }, 403);
	}
	const alertId = params.alertId;
	if (!alertId || !ObjectId.isValid(alertId)) return json({ error: "Invalid alert ID", code: "VALIDATION_ERROR" }, 400);
	return { session, db, orgId, alertId: new ObjectId(alertId) };
}

export async function GET({ params, request }: APIContext): Promise<Response> {
	const ctx = await context(params, request, "drift.view");
	if (ctx instanceof Response) return ctx;
	const alert = await new DriftRepository(ctx.db, ctx.orgId).findAlertById(ctx.alertId);
	return alert ? json(alert) : json({ error: "Drift alert not found", code: "NOT_FOUND" }, 404);
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
	const ctx = await context(params, request, "drift.configure");
	if (ctx instanceof Response) return ctx;
	const body = await request.json().catch(() => null) as Record<string, unknown> | null;
	if (!body) return json({ error: "Invalid JSON", code: "INVALID_BODY" }, 400);
	try {
		const service = new DriftService(ctx.db, ctx.orgId);
		if (body.action === "add_challenger") {
			return json(await service.addChallenger(ctx.alertId, {
				actorId: new ObjectId(ctx.session.user.id),
				headers: request.headers,
			}));
		}
		if (body.status !== "acknowledged" && body.status !== "dismissed") {
			return json({ error: "status must be acknowledged or dismissed", code: "VALIDATION_ERROR" }, 400);
		}
		return json(await service.transition(ctx.alertId, {
			status: body.status,
			reason: typeof body.reason === "string" ? body.reason : undefined,
		}, {
			actorId: new ObjectId(ctx.session.user.id),
			headers: request.headers,
		}));
	} catch (err) {
		const message = err instanceof Error ? err.message : "Failed to update drift alert";
		return json({ error: message, code: message.includes("not found") ? "NOT_FOUND" : "VALIDATION_ERROR" }, message.includes("not found") ? 404 : 400);
	}
}
