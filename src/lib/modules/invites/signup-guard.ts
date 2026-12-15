import type { Db } from "mongodb";
import { APIError } from "better-auth/api";
import {
  INVITE_TOKEN_HEADER,
  PENDING_INVITE_SIGNUP_MESSAGE,
} from "./invite.schema";
import { findActiveInvitesByEmail } from "./invite.repository";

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

/**
 * Blocks a new account when this email has a pending invite, unless the
 * request carries that invite's token (the visitor opened the invite link).
 */
export async function enforcePendingInviteOnSignup(
  db: Db,
  email: string,
  context: SignupInviteContext | null,
): Promise<void> {
  const pending = await findActiveInvitesByEmail(db, email);
  if (pending.length === 0) return;

  const token = inviteTokenFromSignupContext(context);
  if (token && pending.some((invite) => invite.token === token)) return;

  throw new APIError("FORBIDDEN", {
    message: PENDING_INVITE_SIGNUP_MESSAGE,
  });
}
