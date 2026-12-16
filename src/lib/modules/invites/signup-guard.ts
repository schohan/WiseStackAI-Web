import type { Db } from "mongodb";
import { APIError } from "better-auth/api";
import {
  INVITE_LINK_INVALID_MESSAGE,
  INVITE_SIGNUP_EMAIL_MISMATCH_MESSAGE,
  INVITE_TOKEN_HEADER,
  PENDING_INVITE_SIGNUP_MESSAGE,
} from "./invite.schema";
import {
  findActiveInviteByToken,
  findActiveInvitesByEmail,
} from "./invite.repository";

interface HeaderSource {
  get(name: string): string | null;
}

/** Endpoint context fields the signup hook uses to recognize an invite link. */
export interface SignupInviteContext {
  headers?: HeaderSource | null;
  request?: { headers?: HeaderSource | null } | null;
  body?: unknown;
}

function headerValue(headers: HeaderSource | null | undefined): string | null {
  if (!headers || typeof headers.get !== "function") return null;
  const value = headers.get(INVITE_TOKEN_HEADER);
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function inviteTokenFromSignupContext(
  context: SignupInviteContext | null,
): string | null {
  if (!context) return null;
  return headerValue(context.headers) ?? headerValue(context.request?.headers);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * An invite is tied to one email address.
 * - Signup through an invite link (the request carries its token) must use
 *   the invited email, and the invite must still be pending.
 * - Signup without the link is blocked while this email has a pending invite.
 */
export async function enforcePendingInviteOnSignup(
  db: Db,
  email: string,
  context: SignupInviteContext | null,
): Promise<void> {
  const token = inviteTokenFromSignupContext(context);
  if (token) {
    const invite = await findActiveInviteByToken(db, token);
    if (!invite) {
      throw new APIError("FORBIDDEN", { message: INVITE_LINK_INVALID_MESSAGE });
    }
    if (normalizeEmail(invite.email) !== normalizeEmail(email)) {
      throw new APIError("FORBIDDEN", {
        message: INVITE_SIGNUP_EMAIL_MISMATCH_MESSAGE,
      });
    }
    return;
  }

  const pending = await findActiveInvitesByEmail(db, email);
  if (pending.length === 0) return;

  throw new APIError("FORBIDDEN", {
    message: PENDING_INVITE_SIGNUP_MESSAGE,
  });
}
