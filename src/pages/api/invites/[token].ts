import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth } from "../../../lib/middleware";
import { bindRequestIdentity } from "../../../lib/request-context";
import { InviteService } from "../../../lib/modules/invites/invite.service";
import {
  InviteNotFoundError,
  InviteExpiredError,
  InviteAlreadyAcceptedError,
  InviteEmailMismatchError,
} from "../../../lib/modules/invites/invite.schema";
import { logger } from "../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params }: APIContext): Promise<Response> {
  const { token } = params;
  if (!token) {
    return jsonResponse(
      { error: "Missing invite token", code: "MISSING_TOKEN" },
      400,
    );
  }

  try {
    const db = getMongoDb();
    const service = new InviteService(db, new ObjectId());
    const details = await service.getInviteByToken(token);

    if (!details) {
      return jsonResponse(
        { error: "Invite not found", code: "INVITE_NOT_FOUND" },
        404,
      );
    }

    return jsonResponse(details);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const { token } = params;
  if (!token) {
    return jsonResponse(
      { error: "Missing invite token", code: "MISSING_TOKEN" },
      400,
    );
  }

  try {
    const db = getMongoDb();
    const service = new InviteService(db, new ObjectId());
    const accepted = await service.acceptInvite(
      token,
      new ObjectId(session.user.id),
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    bindRequestIdentity({ orgId: accepted.organizationId.toString() });
    return jsonResponse(accepted);
  } catch (err) {
    if (err instanceof InviteNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "INVITE_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof InviteExpiredError) {
      return jsonResponse(
        { error: err.message, code: "INVITE_EXPIRED" },
        410,
      );
    }
    if (err instanceof InviteEmailMismatchError) {
      return jsonResponse(
        { error: err.message, code: "INVITE_EMAIL_MISMATCH" },
        403,
      );
    }
    if (err instanceof InviteAlreadyAcceptedError) {
      return jsonResponse(
        { error: err.message, code: "INVITE_ALREADY_ACCEPTED" },
        409,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
