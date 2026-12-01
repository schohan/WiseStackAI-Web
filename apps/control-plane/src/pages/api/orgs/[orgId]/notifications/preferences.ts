import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, resolveTenantContext } from "../../../../../lib/middleware";
import {
  IN_APP_EVENT_TYPES,
  getMutedEventTypes,
  parseMutedEventTypes,
  setMutedEventTypes,
} from "../../../../../lib/modules/notification/notification-preferences";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** The member's own in-app notification settings for this org. */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const muted = await getMutedEventTypes(db, orgId, new ObjectId(session.user.id));
  return jsonResponse({ eventTypes: IN_APP_EVENT_TYPES, mutedEventTypes: muted });
}

/** `{ mutedEventTypes }`. Requests to approve a decision still arrive for approvers. */
export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const body = (await request.json().catch(() => ({}))) as { mutedEventTypes?: unknown };
  const muted = parseMutedEventTypes(body.mutedEventTypes);
  if ("error" in muted) return jsonResponse({ error: muted.error, code: "VALIDATION_ERROR" }, 400);
  return jsonResponse({ mutedEventTypes: await setMutedEventTypes(db, orgId, new ObjectId(session.user.id), muted) });
}
