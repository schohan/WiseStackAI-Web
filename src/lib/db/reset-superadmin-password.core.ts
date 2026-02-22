import type { Db } from "mongodb";
import { hashPassword } from "better-auth/crypto";

export class UserNotFoundError extends Error {
  constructor(email: string) {
    super(`No user found with email: ${email}`);
    this.name = "UserNotFoundError";
  }
}

export class CredentialAccountNotFoundError extends Error {
  constructor(email: string) {
    super(`No credential account found for user: ${email}`);
    this.name = "CredentialAccountNotFoundError";
  }
}

/**
 * Resets the password for an existing user.
 * Throws if the user or their credential account doesn't exist.
 */
export async function resetSuperadminPassword(
  db: Db,
  email: string,
  newPassword: string,
): Promise<void> {
  const usersCollection = db.collection("user");
  const accountsCollection = db.collection("account");
  const auditLogsCollection = db.collection("auditLogs");

  const existingUser = await usersCollection.findOne({ email });
  if (!existingUser) {
    throw new UserNotFoundError(email);
  }

  const hashedPassword = await hashPassword(newPassword);
  const now = new Date();

  const result = await accountsCollection.updateOne(
    { userId: existingUser._id.toString(), providerId: "credential" },
    { $set: { password: hashedPassword, updatedAt: now } },
  );

  if (result.matchedCount === 0) {
    throw new CredentialAccountNotFoundError(email);
  }

  console.log(`  ✓ Password updated for ${email}`);

  await auditLogsCollection.insertOne({
    organizationId: null,
    actor: { userId: null, type: "system" as const },
    action: "superadmin.password-reset",
    resourceType: "user",
    resourceId: existingUser._id,
    before: null,
    after: { email },
    metadata: { ip: "system", userAgent: "reset-password-script" },
    timestamp: now,
  });
  console.log(`  ✓ Logged password reset to audit log`);
}
