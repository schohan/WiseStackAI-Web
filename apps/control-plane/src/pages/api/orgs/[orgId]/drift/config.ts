import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { AuditLogRepository } from "../../../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../../../lib/modules/audit/audit.helper";
import { DriftRepository } from "../../../../../lib/features/drift/workflows/watch/drift.repository";
import { getDriftAccess } from "../../../../../lib/features/drift/workflows/watch/drift-access";

export const prerender = false;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

export async function GET({ params, request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;
	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;
	const permission = await requirePermission(db, session.user.id, orgId, "org.manage");
	if (permission instanceof Response) return permission;
	const access = await getDriftAccess(db, orgId);
	if (!access.featureEnabled) return json({ error: "Drift monitoring is not enabled", code: "FEATURE_DISABLED" }, 403);
	return json(await new DriftRepository(db, orgId).getConfig());
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;
	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;
	const permission = await requirePermission(db, session.user.id, orgId, "org.manage");
	if (permission instanceof Response) return permission;
	const access = await getDriftAccess(db, orgId);
	if (!access.featureEnabled) return json({ error: "Drift monitoring is not enabled", code: "FEATURE_DISABLED" }, 403);
	const body = await request.json().catch(() => null) as Record<string, unknown> | null;
	if (!body) return json({ error: "Invalid JSON", code: "INVALID_BODY" }, 400);
	const schedule = body.schedule === "weekly" ? "weekly" : "daily";
	const threshold = Number(body.economicSavingsThresholdPercent ?? 15);
	if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
		return json({ error: "economicSavingsThresholdPercent must be 0-100", code: "VALIDATION_ERROR" }, 400);
	}
	const repo = new DriftRepository(db, orgId);
	const before = await repo.getConfig();
	let scoreTolerance: number | undefined;
	if (body.scoreTolerance !== undefined) {
		scoreTolerance = Number(body.scoreTolerance);
		if (!Number.isFinite(scoreTolerance) || scoreTolerance < 0 || scoreTolerance > 1) {
			return json({ error: "scoreTolerance must be between 0 and 1", code: "VALIDATION_ERROR" }, 400);
		}
	}
	let maxCreditsPerRun: number | null | undefined;
	if (body.maxCreditsPerRun === null) {
		maxCreditsPerRun = null;
	} else if (body.maxCreditsPerRun !== undefined) {
		maxCreditsPerRun = Number(body.maxCreditsPerRun);
		if (!Number.isInteger(maxCreditsPerRun) || maxCreditsPerRun < 0) {
			return json({ error: "maxCreditsPerRun must be a non-negative integer", code: "VALIDATION_ERROR" }, 400);
		}
	}
	const publishFunctionalAlerts = body.publishFunctionalAlerts === undefined
		? before.publishFunctionalAlerts
		: body.publishFunctionalAlerts === true;
	const config = await repo.updateConfig({
		enabled: body.enabled !== false,
		schedule,
		economicSavingsThresholdPercent: threshold,
		notifyInApp: body.notifyInApp !== false,
		scoreTolerance,
		maxCreditsPerRun,
		publishFunctionalAlerts,
	});
	await new AuditLogRepository(db).log(createAuditEntry({
		organizationId: orgId,
		actor: { userId: new ObjectId(session.user.id), type: "user" },
		action: "drift.config.update",
		resourceType: "drift_config",
		resourceId: config._id,
		before: before as unknown as Record<string, unknown>,
		after: config as unknown as Record<string, unknown>,
		headers: request.headers,
	}));
	return json(config);
}
