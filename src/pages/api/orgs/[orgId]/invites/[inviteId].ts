import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { InviteService } from "../../../../../lib/modules/invites/invite.service";
import { InviteNotFoundError } from "../../../../../lib/modules/invites/invite.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function DELETE({
  params,
  request,
}: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "member.invite",
  );
  if (permCheck instanceof Response) return permCheck;

  const { inviteId } = params;
  if (!inviteId || !ObjectId.isValid(inviteId)) {
    return jsonResponse(
      { error: "Invalid invite ID", code: "INVALID_INVITE_ID" },
      400,
    );
  }

  try {
    const service = new InviteService(db, orgId);
    await service.revokeInvite(new ObjectId(inviteId), {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof InviteNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "INVITE_NOT_FOUND" },
        404,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
