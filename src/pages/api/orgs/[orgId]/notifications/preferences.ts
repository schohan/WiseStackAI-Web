import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, resolveTenantContext } from "../../../../../lib/middleware";
import {
  EMAIL_EVENT_TYPES,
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
  const userId = new ObjectId(session.user.id);
  const [muted, mutedEmail] = await Promise.all([
    getMutedEventTypes(db, orgId, userId),
    getMutedEventTypes(db, orgId, userId, "email"),
  ]);
  return jsonResponse({
    eventTypes: IN_APP_EVENT_TYPES,
    emailEventTypes: EMAIL_EVENT_TYPES,
    mutedEventTypes: muted,
    mutedEmailEventTypes: mutedEmail,
  });
}

/** `{ mutedEventTypes?, mutedEmailEventTypes? }`. Requests to approve a decision still arrive for approvers. */
export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const body = (await request.json().catch(() => ({}))) as { mutedEventTypes?: unknown; mutedEmailEventTypes?: unknown };
  const userId = new ObjectId(session.user.id);
  const result: Record<string, unknown> = {};
  for (const [key, channel] of [["mutedEventTypes", "inApp"], ["mutedEmailEventTypes", "email"]] as const) {
    if (body[key] === undefined) continue;
    const muted = parseMutedEventTypes(body[key]);
    if ("error" in muted) return jsonResponse({ error: muted.error, code: "VALIDATION_ERROR" }, 400);
    result[key] = await setMutedEventTypes(db, orgId, userId, muted, channel);
  }
  return jsonResponse(result);
}
