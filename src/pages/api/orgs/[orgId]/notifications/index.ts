import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, resolveTenantContext } from "../../../../../lib/middleware";
import { NotificationService } from "../../../../../lib/modules/notification/notification.service";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** The signed-in member's own notifications in this org, newest first, with the unread count. */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const userId = new ObjectId(session.user.id);
  const service = new NotificationService(db, orgId);
  const [items, unread] = await Promise.all([service.list(userId, 20), service.unreadCount(userId)]);
  return jsonResponse({
    unread,
    notifications: items.map((item) => ({
      id: item._id.toString(),
      eventType: item.eventType,
      title: item.title,
      message: item.message,
      href: item.href,
      severity: item.severity,
      read: Boolean(item.readAt),
      createdAt: item.createdAt.toISOString(),
    })),
  });
}

/** Marks one notification (`{ id }`) or all of the member's notifications (`{}`) read. */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const body = (await request.json().catch(() => ({}))) as { id?: unknown };
  const userId = new ObjectId(session.user.id);
  const service = new NotificationService(db, orgId);
  if (body.id !== undefined) {
    if (typeof body.id !== "string" || !ObjectId.isValid(body.id)) return jsonResponse({ error: "Invalid notification id" }, 400);
    return jsonResponse({ updated: (await service.markRead(new ObjectId(body.id), userId)) ? 1 : 0 });
  }
  return jsonResponse({ updated: await service.markAllRead(userId) });
}
