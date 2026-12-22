import type { APIContext } from "astro";
import { getMongoDb } from "../../../lib/db-config";
import { getAuth } from "../../../lib/auth";
import { requireAuth } from "../../../lib/middleware";
import {
  CredentialAccountRequiredError,
  PasswordPolicyError,
  assertPasswordPolicy,
  hasCredentialAccount,
  recordPasswordAudit,
} from "../../../lib/modules/auth/password.service";
import { sendPasswordChangedEmail } from "../../../lib/shared/email/password-email";
import { logger } from "../../../lib/shared/logger";

export const prerender = false;

function json(data: unknown, status = 200, extraHeaders?: Headers): Response {
  const headers = extraHeaders ?? new Headers();
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify(data), { status, headers });
}

function copySetCookies(from: Response): Headers {
  const headers = new Headers();
  const cookies = from.headers.getSetCookie?.() ?? [];
  for (const cookie of cookies) {
    headers.append("Set-Cookie", cookie);
  }
  if (cookies.length === 0) {
    const single = from.headers.get("set-cookie");
    if (single) headers.append("Set-Cookie", single);
  }
  return headers;
}

function authFailure(message: string): Response {
  if (message === "Invalid password") {
    return json({ error: "Current password is incorrect.", code: "INVALID_PASSWORD" }, 400);
  }
  if (message === "Password too short" || message === "Password too long") {
    return json({ error: message, code: "PASSWORD_POLICY" }, 400);
  }
  if (message === "Credential account not found") {
    return json(
      {
        error: "This account uses social sign-in and does not have a password.",
        code: "CREDENTIAL_ACCOUNT_REQUIRED",
      },
      409,
    );
  }
  return json({ error: "Could not change password.", code: "PASSWORD_CHANGE_FAILED" }, 400);
}

/**
 * POST /api/user/password
 * Signed-in user changes their own password. Requires the current password.
 */
export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  let body: { currentPassword?: unknown; newPassword?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON", code: "INVALID_JSON" }, 400);
  }

  if (typeof body.currentPassword !== "string" || typeof body.newPassword !== "string") {
    return json(
      { error: "Current password and new password are required.", code: "INVALID_BODY" },
      400,
    );
  }

  const db = getMongoDb();
  const hasCredential = await hasCredentialAccount(db, session.user.id);
  if (!hasCredential) {
    return json(
      {
        error: "This account uses social sign-in and does not have a password.",
        code: "CREDENTIAL_ACCOUNT_REQUIRED",
      },
      409,
    );
  }

  try {
    assertPasswordPolicy(body.newPassword);
  } catch (err) {
    if (err instanceof PasswordPolicyError) {
      return json({ error: err.message, code: "PASSWORD_POLICY" }, 400);
    }
    throw err;
  }

  let authResponse: Response;
  try {
    authResponse = await getAuth().api.changePassword({
      body: {
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
        revokeOtherSessions: true,
      },
      headers: request.headers,
      asResponse: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not change password.";
    if (err instanceof CredentialAccountRequiredError) {
      return json({ error: err.message, code: "CREDENTIAL_ACCOUNT_REQUIRED" }, 409);
    }
    return authFailure(message);
  }

  if (!authResponse.ok) {
    let message = "Could not change password.";
    try {
      const errBody = (await authResponse.json()) as { message?: string };
      if (errBody.message) message = errBody.message;
    } catch {
      // Keep the fallback message.
    }
    return authFailure(message);
  }

  try {
    await sendPasswordChangedEmail({
      to: session.user.email,
      changedAt: new Date(),
    });
    await recordPasswordAudit(db, {
      action: "auth.password_change",
      actorUserId: session.user.id,
      targetUserId: session.user.id,
      organizationId: null,
      mode: "self",
      headers: request.headers,
    });
  } catch (err) {
    logger.error({ err }, "[password change] notification failed");
  }

  return json({ ok: true }, 200, copySetCookies(authResponse));
}
