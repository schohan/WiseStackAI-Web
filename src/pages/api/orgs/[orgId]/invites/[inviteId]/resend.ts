import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { InviteService } from "../../../../../../lib/modules/invites/invite.service";
import { InviteAlreadyAcceptedError, InviteNotFoundError } from "../../../../../../lib/modules/invites/invite.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** Sends a pending invite again with a new link and a fresh 7-day expiry. */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "member.invite");
  if (permCheck instanceof Response) return permCheck;
  if (!params.inviteId || !ObjectId.isValid(params.inviteId)) {
    return jsonResponse({ error: "Invalid invite ID", code: "VALIDATION_ERROR" }, 400);
  }
  try {
    const invite = await new InviteService(db, orgId).resendInvite(new ObjectId(params.inviteId), {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse(invite);
  } catch (err) {
    if (err instanceof InviteNotFoundError) return jsonResponse({ error: "Invite not found", code: "NOT_FOUND" }, 404);
    if (err instanceof InviteAlreadyAcceptedError) {
      return jsonResponse({ error: "This invite was already accepted.", code: "ALREADY_ACCEPTED" }, 409);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
