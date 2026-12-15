import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { SystemConfigService } from "../../../../../lib/modules/system-config/system-config.service";
import { WEBHOOK_EVENT_TYPES, type WebhookEventType } from "../../../../../lib/modules/webhook/webhook.schema";
import { WebhookService } from "../../../../../lib/modules/webhook/webhook.service";
import { AuditLogRepository } from "../../../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../../../lib/modules/audit/audit.helper";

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
	return { session, db, orgId };
}

export async function GET({ params, request }: APIContext): Promise<Response> {
	const ctx = await base(params, request, "webhook.view");
	if (ctx instanceof Response) return ctx;
	return json({ webhooks: await new WebhookService(ctx.db, ctx.orgId).list(), eventTypes: WEBHOOK_EVENT_TYPES });
}

export async function POST({ params, request }: APIContext): Promise<Response> {
	const ctx = await base(params, request, "webhook.manage");
	if (ctx instanceof Response) return ctx;
	const body = await request.json().catch(() => null) as Record<string, unknown> | null;
	if (!body || typeof body.name !== "string" || typeof body.url !== "string" || !Array.isArray(body.events)) {
		return json({ error: "name, url, and events are required", code: "VALIDATION_ERROR" }, 400);
	}
	const events = body.events.filter((event): event is WebhookEventType =>
		typeof event === "string" && (WEBHOOK_EVENT_TYPES as readonly string[]).includes(event));
	if (!events.length) return json({ error: "At least one valid event is required", code: "VALIDATION_ERROR" }, 400);
	try {
		const webhook = await new WebhookService(ctx.db, ctx.orgId).create({
			name: body.name.trim(),
			url: body.url,
			events,
			kind: body.kind === "slack_incoming" ? "slack_incoming" : "generic",
		}, new ObjectId(ctx.session.user.id));
		await new AuditLogRepository(ctx.db).log(createAuditEntry({
			organizationId: ctx.orgId,
			actor: { userId: new ObjectId(ctx.session.user.id), type: "user" },
			action: "webhook.create",
			resourceType: "webhook",
			resourceId: webhook._id,
			after: { name: webhook.name, url: webhook.url, events: webhook.events, kind: webhook.kind },
			headers: request.headers,
		}));
		// The signing secret is returned only once at creation; list/detail redact it.
		return json(webhook, 201);
	} catch (err) {
		return json({ error: err instanceof Error ? err.message : "Failed to create webhook", code: "VALIDATION_ERROR" }, 400);
	}
}
