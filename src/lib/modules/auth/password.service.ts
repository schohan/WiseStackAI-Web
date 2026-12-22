import { ObjectId, type Db } from "mongodb";
import { hashPassword } from "better-auth/crypto";
import { AUTH_COLLECTIONS } from "./auth.schema";
import { logAudit } from "../../middleware/audit";
import { createAuditEntry } from "../audit/audit.helper";
import type { AuditAction } from "../audit/audit.schema";
import { sendPasswordChangedEmail } from "../../shared/email/password-email";
import { logger } from "../../shared/logger";

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export class PasswordPolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PasswordPolicyError";
  }
}

export class CredentialAccountRequiredError extends Error {
  constructor() {
    super("This account uses social sign-in and does not have a password.");
    this.name = "CredentialAccountRequiredError";
  }
}

export function assertPasswordPolicy(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new PasswordPolicyError(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new PasswordPolicyError(
      `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`,
    );
  }
}

function userIdVariants(userId: string | ObjectId): Array<string | ObjectId> {
  const asString = userId instanceof ObjectId ? userId.toHexString() : String(userId);
  const variants: Array<string | ObjectId> = [asString];
  if (ObjectId.isValid(asString)) {
    variants.push(new ObjectId(asString));
  }
  return variants;
}

function credentialQuery(userId: string | ObjectId): Record<string, unknown> {
  return {
    providerId: "credential",
    userId: { $in: userIdVariants(userId) },
  };
}

export async function hasCredentialAccount(
  db: Db,
  userId: string | ObjectId,
): Promise<boolean> {
  const account = await db.collection(AUTH_COLLECTIONS.accounts).findOne(credentialQuery(userId), {
    projection: { _id: 1 },
  });
  return account != null;
}

/** Hex user ids that have an email/password account. */
export async function findCredentialUserIds(
  db: Db,
  userIds: Array<string | ObjectId>,
): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const variants = userIds.flatMap((id) => userIdVariants(id));
  const accounts = await db
    .collection(AUTH_COLLECTIONS.accounts)
    .find(credentialQueryFromVariants(variants), { projection: { userId: 1 } })
    .toArray();

  const ids = new Set<string>();
  for (const account of accounts) {
    const raw = account.userId;
    if (raw instanceof ObjectId) ids.add(raw.toHexString());
    else if (raw != null) ids.add(String(raw));
  }
  return ids;
}

function credentialQueryFromVariants(
  variants: Array<string | ObjectId>,
): Record<string, unknown> {
  return {
    providerId: "credential",
    userId: { $in: variants },
  };
}

export async function setCredentialPassword(
  db: Db,
  userId: string | ObjectId,
  newPassword: string,
): Promise<void> {
  assertPasswordPolicy(newPassword);
  const hashedPassword = await hashPassword(newPassword);
  const result = await db.collection(AUTH_COLLECTIONS.accounts).updateOne(credentialQuery(userId), {
    $set: { password: hashedPassword, updatedAt: new Date() },
  });
  if (result.matchedCount === 0) {
    throw new CredentialAccountRequiredError();
  }
}

export async function revokeUserSessions(
  db: Db,
  userId: string | ObjectId,
): Promise<void> {
  await db.collection(AUTH_COLLECTIONS.sessions).deleteMany({
    userId: { $in: userIdVariants(userId) },
  });
}

export async function recordPasswordAudit(
  db: Db,
  params: {
    action: Extract<
      AuditAction,
      "auth.password_change" | "auth.password_reset_requested" | "auth.password_reset"
    >;
    actorUserId: string;
    targetUserId: string;
    organizationId: ObjectId | null;
    mode: "self" | "admin_set" | "link";
    headers: Headers;
  },
): Promise<void> {
  if (!ObjectId.isValid(params.actorUserId)) return;
  const resourceId = ObjectId.isValid(params.targetUserId)
    ? new ObjectId(params.targetUserId)
    : params.targetUserId;

  await logAudit(
    db,
    createAuditEntry({
      organizationId: params.organizationId,
      actor: { userId: new ObjectId(params.actorUserId), type: "user" },
      action: params.action,
      resourceType: "user",
      resourceId,
      after: { mode: params.mode },
      headers: params.headers,
    }),
  );
}

/** After a reset-link password is saved: revoke sessions, notify, and audit. */
export async function notifyPasswordResetComplete(
  db: Db,
  user: { id: string; email: string },
  headers: Headers,
): Promise<void> {
  await revokeUserSessions(db, user.id);
  await sendPasswordChangedEmail({ to: user.email, changedAt: new Date() });
  try {
    await recordPasswordAudit(db, {
      action: "auth.password_reset",
      actorUserId: user.id,
      targetUserId: user.id,
      organizationId: null,
      mode: "link",
      headers,
    });
  } catch (err) {
    logger.error({ err }, "[password reset] audit log failed");
  }
}
