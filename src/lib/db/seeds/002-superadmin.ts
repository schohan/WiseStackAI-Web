import { ObjectId, type Db } from "mongodb";
import { hashPassword } from "better-auth/crypto";
import type { Seed } from "./001-rbac.js";

function getRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `[seed-002] Missing required environment variable: ${name}`,
    );
  }
  return value;
}

export const seed002Superadmin: Seed = {
  name: "bootstrap-superadmin",
  version: 2,
  async run(db: Db): Promise<void> {
    const email = getRequiredEnv("SUPERADMIN_EMAIL");
    const password = getRequiredEnv("SUPERADMIN_PASSWORD");
    const name = process.env.SUPERADMIN_NAME ?? "Superadmin";

    // Better Auth uses `user` collection by default (singular).
    // If the auth config sets `usePlural: true`, update to `users` / `accounts`.
    const usersCollection = db.collection("user");
    const accountsCollection = db.collection("account");
    const membershipsCollection = db.collection("memberships");
    const rolesCollection = db.collection("roles");
    const auditLogsCollection = db.collection("auditLogs");

    // ── Idempotency check ──────────────────────────────────────────
    const existingUser = await usersCollection.findOne({ email });
    if (existingUser) {
      console.log(
        `  – Superadmin user already exists (${email}). Skipping.`,
      );
      return;
    }

    // ── Resolve superadmin role ────────────────────────────────────
    const superadminRole = await rolesCollection.findOne({
      name: "superadmin",
    });
    if (!superadminRole) {
      throw new Error(
        "[seed-002] superadmin role not found. Ensure 001-rbac seed has run first.",
      );
    }

    // ── Hash password using Better Auth's scrypt implementation ────
    const hashedPassword = await hashPassword(password);

    // ── Create user document (Better Auth schema) ──────────────────
    const now = new Date();
    const userId = new ObjectId();

    await usersCollection.insertOne({
      _id: userId,
      email,
      name,
      emailVerified: true,
      image: null,
      createdAt: now,
      updatedAt: now,
    });
    console.log(`  ✓ Created superadmin user: ${email}`);

    // ── Create credential account (Better Auth stores passwords here)
    const accountId = new ObjectId();
    await accountsCollection.insertOne({
      _id: accountId,
      userId: userId.toString(),
      providerId: "credential",
      accountId: userId.toString(),
      password: hashedPassword,
      createdAt: now,
      updatedAt: now,
    });
    console.log(`  ✓ Created credential account for superadmin`);

    // ── Create system-wide membership (no organizationId) ──────────
    await membershipsCollection.insertOne({
      userId,
      organizationId: null,
      teamId: null,
      roleId: superadminRole._id,
      createdAt: now,
      updatedAt: now,
    });
    console.log(`  ✓ Created superadmin membership`);

    // ── Audit log ──────────────────────────────────────────────────
    await auditLogsCollection.insertOne({
      organizationId: null,
      actor: { userId: null, type: "system" as const },
      action: "superadmin.bootstrap",
      resourceType: "user",
      resourceId: userId,
      before: null,
      after: { email, name, role: "superadmin" },
      metadata: { ip: "system", userAgent: "seed-script" },
      timestamp: now,
    });
    console.log(`  ✓ Logged bootstrap event to audit log`);

    console.log("[seed-002] Superadmin bootstrap complete.");
  },
};
