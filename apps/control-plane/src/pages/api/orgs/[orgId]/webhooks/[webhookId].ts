import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { WEBHOOK_EVENT_TYPES, type WebhookEventType } from "../../../../../lib/modules/webhook/webhook.schema";
import { WebhookService } from "../../../../../lib/modules/webhook/webhook.service";
import { AuditLogRepository } from "../../../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../../../lib/modules/audit/audit.helper";
import { SystemConfigService } from "../../../../../lib/modules/system-config/system-config.service";

export const prerender = false;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function base(params: APIContext["params"], request: Request, permissionKey: "webhook.view" | "webhook.manage") {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;
	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;
	const permission = await requirePermission(db, session.user.id, orgId, permissionKey);
	if (permission instanceof Response) return permission;
	if (!(await new SystemConfigService(db).isFeatureEnabled(orgId, "enableWebhooks"))) return json({ error: "Outbound webhooks are not enabled", code: "FEATURE_DISABLED" }, 403);
	if (!params.webhookId || !ObjectId.isValid(params.webhookId)) return json({ error: "Invalid webhook ID", code: "VALIDATION_ERROR" }, 400);
	return { session, db, orgId, id: new ObjectId(params.webhookId) };
}

export async function GET({ params, request }: APIContext): Promise<Response> {
	const ctx = await base(params, request, "webhook.view");
	if (ctx instanceof Response) return ctx;
	const result = await new WebhookService(ctx.db, ctx.orgId).get(ctx.id);
	return result ? json(result) : json({ error: "Webhook not found", code: "NOT_FOUND" }, 404);
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
	const ctx = await base(params, request, "webhook.manage");
	if (ctx instanceof Response) return ctx;
	const body = await request.json().catch(() => null) as Record<string, unknown> | null;
	if (!body) return json({ error: "Invalid JSON", code: "INVALID_BODY" }, 400);
	const events = Array.isArray(body.events)
		? body.events.filter((event): event is WebhookEventType => typeof event === "string" && (WEBHOOK_EVENT_TYPES as readonly string[]).includes(event))
		: undefined;
	try {
		const webhook = await new WebhookService(ctx.db, ctx.orgId).update(ctx.id, {
			name: typeof body.name === "string" ? body.name.trim() : undefined,
			url: typeof body.url === "string" ? body.url : undefined,
			events,
			active: typeof body.active === "boolean" ? body.active : undefined,
		});
		if (!webhook) return json({ error: "Webhook not found", code: "NOT_FOUND" }, 404);
		await audit(ctx, request, "webhook.update", { name: webhook.name, events: webhook.events, active: webhook.active });
		return json({ ...webhook, secret: undefined });
	} catch (err) {
		return json({ error: err instanceof Error ? err.message : "Failed to update webhook", code: "VALIDATION_ERROR" }, 400);
	}
}

export async function DELETE({ params, request }: APIContext): Promise<Response> {
	const ctx = await base(params, request, "webhook.manage");
	if (ctx instanceof Response) return ctx;
	if (!(await new WebhookService(ctx.db, ctx.orgId).delete(ctx.id))) {
		return json({ error: "Webhook not found", code: "NOT_FOUND" }, 404);
	}
	await audit(ctx, request, "webhook.delete", null);
	return new Response(null, { status: 204 });
}

async function audit(
	ctx: Exclude<Awaited<ReturnType<typeof base>>, Response>,
	request: Request,
	action: "webhook.update" | "webhook.delete",
	after: Record<string, unknown> | null,
) {
	await new AuditLogRepository(ctx.db).log(createAuditEntry({
		organizationId: ctx.orgId,
		actor: { userId: new ObjectId(ctx.session.user.id), type: "user" },
		action,
		resourceType: "webhook",
		resourceId: ctx.id,
		after,
		headers: request.headers,
	}));
}
