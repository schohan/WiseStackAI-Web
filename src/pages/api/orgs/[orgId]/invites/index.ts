import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { authPublicBaseURL, auth } from "../../../../../lib/config";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { AUTH_COLLECTIONS } from "../../../../../lib/modules/auth/auth.schema";
import { InviteService } from "../../../../../lib/modules/invites/invite.service";
import {
  ALL_INVITE_ROLES,
  type InviteRole,
  DuplicateInviteError,
  AlreadyMemberError,
  SeatLimitError,
  InvalidRoleScopeError,
} from "../../../../../lib/modules/invites/invite.schema";
import { sendInvitationEmail } from "../../../../../lib/shared/email/invitation-email";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request }: APIContext): Promise<Response> {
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

  const url = new URL(request.url);
  const limit = Math.min(
    Math.max(parseInt(url.searchParams.get("limit") ?? "20", 10) || 20, 1),
    100,
  );
  const offset = Math.max(
    parseInt(url.searchParams.get("offset") ?? "0", 10) || 0,
    0,
  );

  try {
    const service = new InviteService(db, orgId);
    const result = await service.listInvites({ limit, offset });
    return jsonResponse(result);
  } catch {
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function POST({ params, request }: APIContext): Promise<Response> {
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

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  if (typeof body.email !== "string" || !body.email.includes("@")) {
    return jsonResponse(
      { error: "email must be a valid email address", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (
    typeof body.role !== "string" ||
    !ALL_INVITE_ROLES.includes(body.role as InviteRole)
  ) {
    return jsonResponse(
      {
        error: `role must be one of: ${ALL_INVITE_ROLES.join(", ")}`,
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  if (body.teamId !== undefined && body.teamId !== null) {
    if (typeof body.teamId !== "string" || !ObjectId.isValid(body.teamId)) {
      return jsonResponse(
        { error: "teamId must be a valid ObjectId", code: "VALIDATION_ERROR" },
        400,
      );
    }
  }

  try {
    const service = new InviteService(db, orgId);
    const invite = await service.createInvite(
      {
        email: body.email.trim(),
        role: body.role as InviteRole,
        teamId: body.teamId ? new ObjectId(body.teamId as string) : undefined,
        invitedBy: new ObjectId(session.user.id),
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    // Send invitation email (template-based). Failure does not affect the 201 response.
    const baseUrl = authPublicBaseURL ?? auth.baseURL;
    const inviteUrl = `${baseUrl.replace(/\/$/, "")}/invites/${invite.token}`;
    const org = await db.collection("organizations").findOne({ _id: orgId });
    const orgName = (org?.name as string) ?? "Unknown";
    const inviter = await db
      .collection(AUTH_COLLECTIONS.users)
      .findOne({ _id: invite.invitedBy });
    const inviterName = inviter?.name as string | undefined;

    sendInvitationEmail({
      to: invite.email,
      organizationName: orgName,
      role: invite.role,
      inviteUrl,
      inviterName,
      expiresAt: invite.expiresAt,
    }).catch((err) => {
      console.error("[Invitation email] Send failed (invite already created)", err);
    });

    return jsonResponse(invite, 201);
  } catch (err) {
    if (err instanceof InvalidRoleScopeError) {
      return jsonResponse({ error: err.message, code: "INVALID_ROLE_SCOPE" }, 400);
    }
    if (err instanceof AlreadyMemberError) {
      return jsonResponse({ error: err.message, code: "ALREADY_MEMBER" }, 409);
    }
    if (err instanceof DuplicateInviteError) {
      return jsonResponse({ error: err.message, code: "DUPLICATE_INVITE" }, 409);
    }
    if (err instanceof SeatLimitError) {
      return jsonResponse({ error: err.message, code: "SEAT_LIMIT" }, 403);
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
