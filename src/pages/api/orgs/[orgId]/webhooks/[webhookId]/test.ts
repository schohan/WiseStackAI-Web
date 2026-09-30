import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { AuditLogRepository } from "../../../../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../../../../lib/modules/audit/audit.helper";
import { WebhookService } from "../../../../../../lib/modules/webhook/webhook.service";
import { SystemConfigService } from "../../../../../../lib/modules/system-config/system-config.service";

export const prerender = false;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

export async function POST({ params, request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;
	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;
	const permission = await requirePermission(db, session.user.id, orgId, "webhook.manage");
	if (permission instanceof Response) return permission;
	if (!(await new SystemConfigService(db).isFeatureEnabled(orgId, "enableWebhooks"))) return json({ error: "Outbound webhooks are not enabled", code: "FEATURE_DISABLED" }, 403);
	if (!params.webhookId || !ObjectId.isValid(params.webhookId)) return json({ error: "Invalid webhook ID", code: "VALIDATION_ERROR" }, 400);
	const id = new ObjectId(params.webhookId);
	try {
		await new WebhookService(db, orgId).test(id);
		await new AuditLogRepository(db).log(createAuditEntry({
			organizationId: orgId,
			actor: { userId: new ObjectId(session.user.id), type: "user" },
			action: "webhook.test",
			resourceType: "webhook",
			resourceId: id,
			after: { delivered: true },
			headers: request.headers,
		}));
		return json({ delivered: true });
	} catch (err) {
		return json({ error: err instanceof Error ? err.message : "Test delivery failed", code: "DELIVERY_FAILED" }, 502);
	}
}
