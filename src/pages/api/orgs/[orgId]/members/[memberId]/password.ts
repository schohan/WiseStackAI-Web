import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { getAuth } from "../../../../../../lib/auth";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../../lib/middleware";
import { MembershipService } from "../../../../../../lib/modules/membership/membership.service";
import {
  CredentialAccountRequiredError,
  PasswordPolicyError,
  hasCredentialAccount,
  recordPasswordAudit,
  revokeUserSessions,
  setCredentialPassword,
} from "../../../../../../lib/modules/auth/password.service";
import { sendPasswordChangedEmail } from "../../../../../../lib/shared/email/password-email";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function validateMemberId(memberId: string | undefined): ObjectId | Response {
  if (!memberId || !ObjectId.isValid(memberId)) {
    return jsonResponse({ error: "Invalid member ID", code: "INVALID_MEMBER_ID" }, 400);
  }
  return new ObjectId(memberId);
}

/**
 * POST /api/orgs/[orgId]/members/[memberId]/password
 * Org admins and superadmins set a password or email a reset link.
 * OAuth-only members are rejected. Callers cannot reset their own password here.
 */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(db, session.user.id, orgId, "member.manage");
  if (permCheck instanceof Response) return permCheck;

  const memberOid = validateMemberId(params.memberId);
  if (memberOid instanceof Response) return memberOid;

  let body: { mode?: unknown; newPassword?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON", code: "INVALID_JSON" }, 400);
  }

  if (body.mode !== "set" && body.mode !== "link") {
    return jsonResponse(
      { error: "Mode must be set or link.", code: "INVALID_BODY" },
      400,
    );
  }

  const service = new MembershipService(db, orgId);
  const member = await service.getMember(memberOid);
  if (!member) {
    return jsonResponse({ error: "Member not found", code: "MEMBERSHIP_NOT_FOUND" }, 404);
  }

  const targetUserId = member.userId.toString();
  if (targetUserId === session.user.id) {
    return jsonResponse(
      {
        error: "Use your account settings to change your own password.",
        code: "USE_OWN_PASSWORD_CHANGE",
      },
      400,
    );
  }

  const superadminIds = await getSuperadminUserIds(db);
  const targetIsSuperadmin = superadminIds.some((id) => id.toString() === targetUserId);
  const actorIsSuperadmin = superadminIds.some((id) => id.toString() === session.user.id);
  if (targetIsSuperadmin && !actorIsSuperadmin) {
    return jsonResponse(
      {
        error: "Organization admins cannot reset a superadmin password.",
        code: "SUPERADMIN_PROTECTED",
      },
      403,
    );
  }

  const hasCredential = await hasCredentialAccount(db, member.userId);
  if (!hasCredential) {
    return jsonResponse(
      {
        error: "This account uses social sign-in and does not have a password.",
        code: "CREDENTIAL_ACCOUNT_REQUIRED",
      },
      409,
    );
  }

  if (body.mode === "set") {
    if (typeof body.newPassword !== "string" || body.newPassword.length === 0) {
      return jsonResponse(
        { error: "A new password is required.", code: "INVALID_BODY" },
        400,
      );
    }

    try {
      await setCredentialPassword(db, member.userId, body.newPassword);
      await revokeUserSessions(db, member.userId);
    } catch (err) {
      if (err instanceof PasswordPolicyError) {
        return jsonResponse({ error: err.message, code: "PASSWORD_POLICY" }, 400);
      }
      if (err instanceof CredentialAccountRequiredError) {
        return jsonResponse({ error: err.message, code: "CREDENTIAL_ACCOUNT_REQUIRED" }, 409);
      }
      logger.error({ err }, "[admin password set] failed");
      return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
    }

    try {
      if (member.user.email) {
        await sendPasswordChangedEmail({
          to: member.user.email,
          changedAt: new Date(),
        });
      }
      await recordPasswordAudit(db, {
        action: "auth.password_change",
        actorUserId: session.user.id,
        targetUserId,
        organizationId: orgId,
        mode: "admin_set",
        headers: request.headers,
      });
    } catch (err) {
      logger.error({ err }, "[admin password set] notification failed");
    }

    return jsonResponse({ ok: true, mode: "set" });
  }

  if (!member.user.email) {
    return jsonResponse({ error: "Member has no email address.", code: "INVALID_MEMBER" }, 400);
  }

  try {
    await getAuth().api.requestPasswordReset({
      body: {
        email: member.user.email,
        redirectTo: "/reset-password",
      },
      headers: request.headers,
    });
  } catch (err) {
    logger.error({ err }, "[admin password link] failed");
    return jsonResponse(
      { error: "Could not send a password reset link.", code: "RESET_LINK_FAILED" },
      500,
    );
  }

  try {
    await recordPasswordAudit(db, {
      action: "auth.password_reset_requested",
      actorUserId: session.user.id,
      targetUserId,
      organizationId: orgId,
      mode: "link",
      headers: request.headers,
    });
  } catch (err) {
    logger.error({ err }, "[admin password link] audit log failed");
  }

  return jsonResponse({ ok: true, mode: "link" });
}
