import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import type { Db } from "mongodb";
import { verifyPassword } from "better-auth/crypto";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema.js";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import { seed001Rbac } from "../../../lib/db/seeds/001-rbac.js";
import { seed002Superadmin } from "../../../lib/db/seeds/002-superadmin.js";

const TEST_EMAIL = "admin@wisestackai.test";
const TEST_PASSWORD = "SuperSecure!Pass123";
const TEST_NAME = "Test Superadmin";

let db: Db;

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  process.env.SUPERADMIN_EMAIL = TEST_EMAIL;
  process.env.SUPERADMIN_PASSWORD = TEST_PASSWORD;
  process.env.SUPERADMIN_NAME = TEST_NAME;
});

async function runBothSeeds(): Promise<void> {
  await seed001Rbac.run(db);
  await seed002Superadmin.run(db);
}

// ── Verification 1: superadmin user exists after seeding ────────────

describe("superadmin user creation", () => {
  it("should create a user document with correct fields", async () => {
    await runBothSeeds();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    expect(user).not.toBeNull();
    expect(user!.name).toBe(TEST_NAME);
    expect(user!.email).toBe(TEST_EMAIL);
    expect(user!.emailVerified).toBe(true);
    expect(user!.createdAt).toBeInstanceOf(Date);
    expect(user!.updatedAt).toBeInstanceOf(Date);
  });

  it("should create a credential account with a valid password hash", async () => {
    await runBothSeeds();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const account = await db.collection(AUTH_COLLECTIONS.accounts).findOne({
      userId: user!._id.toString(),
      providerId: "credential",
    });

    expect(account).not.toBeNull();
    expect(account!.password).toBeDefined();
    expect(typeof account!.password).toBe("string");
    expect(account!.accountId).toBe(user!._id.toString());
  });

  it("should not store the password in plain text", async () => {
    await runBothSeeds();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const account = await db.collection(AUTH_COLLECTIONS.accounts).findOne({
      userId: user!._id.toString(),
    });

    expect(account!.password).not.toBe(TEST_PASSWORD);
  });
});

// ── Verification 2: password verifiable via Better Auth ─────────────

describe("superadmin credential verification (Better Auth compatible)", () => {
  it("should verify the correct password against the stored hash", async () => {
    await runBothSeeds();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const account = await db.collection(AUTH_COLLECTIONS.accounts).findOne({
      userId: user!._id.toString(),
      providerId: "credential",
    });

    const isValid = await verifyPassword({
      hash: account!.password as string,
      password: TEST_PASSWORD,
    });
    expect(isValid).toBe(true);
  });

  it("should reject an incorrect password", async () => {
    await runBothSeeds();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const account = await db.collection(AUTH_COLLECTIONS.accounts).findOne({
      userId: user!._id.toString(),
      providerId: "credential",
    });

    const isValid = await verifyPassword({
      hash: account!.password as string,
      password: "wrong-password",
    });
    expect(isValid).toBe(false);
  });
});

// ── Verification 3: membership with superadmin role ─────────────────

describe("superadmin membership", () => {
  it("should create a membership linked to the superadmin role", async () => {
    await runBothSeeds();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const superadminRole = await db.collection("roles").findOne({ name: "superadmin" });

    const membership = await db.collection("memberships").findOne({
      userId: user!._id,
      roleId: superadminRole!._id,
    });

    expect(membership).not.toBeNull();
  });

  it("should have system-wide scope (no organizationId)", async () => {
    await runBothSeeds();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const membership = await db.collection("memberships").findOne({
      userId: user!._id,
    });

    expect(membership!.organizationId).toBeNull();
    expect(membership!.teamId).toBeNull();
  });
});

// ── Audit log ───────────────────────────────────────────────────────

describe("superadmin audit log", () => {
  it("should log the bootstrap event with actor type 'system'", async () => {
    await runBothSeeds();

    const auditEntry = await db.collection("auditLogs").findOne({
      action: "superadmin.bootstrap",
    });

    expect(auditEntry).not.toBeNull();
    expect(auditEntry!.actor.type).toBe("system");
    expect(auditEntry!.resourceType).toBe("user");
    expect(auditEntry!.after.email).toBe(TEST_EMAIL);
    expect(auditEntry!.after.role).toBe("superadmin");
    expect(auditEntry!.timestamp).toBeInstanceOf(Date);
  });

  it("should never log the password in the audit entry", async () => {
    await runBothSeeds();

    const auditEntry = await db.collection("auditLogs").findOne({
      action: "superadmin.bootstrap",
    });

    const auditJson = JSON.stringify(auditEntry);
    expect(auditJson).not.toContain(TEST_PASSWORD);
  });
});

// ── Idempotency ─────────────────────────────────────────────────────

describe("idempotency", () => {
  it("should not create a duplicate user when run twice", async () => {
    await runBothSeeds();
    await seed002Superadmin.run(db);

    const users = await db.collection(AUTH_COLLECTIONS.users).find({ email: TEST_EMAIL }).toArray();
    expect(users).toHaveLength(1);
  });

  it("should not create a duplicate membership when run twice", async () => {
    await runBothSeeds();
    await seed002Superadmin.run(db);

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const memberships = await db
      .collection("memberships")
      .find({ userId: user!._id })
      .toArray();
    expect(memberships).toHaveLength(1);
  });

  it("should not create a duplicate audit log when run twice", async () => {
    await runBothSeeds();
    await seed002Superadmin.run(db);

    const logs = await db
      .collection("auditLogs")
      .find({ action: "superadmin.bootstrap" })
      .toArray();
    expect(logs).toHaveLength(1);
  });
});

// ── Error handling ──────────────────────────────────────────────────

describe("error handling", () => {
  it("should throw if SUPERADMIN_EMAIL is missing", async () => {
    delete process.env.SUPERADMIN_EMAIL;
    await seed001Rbac.run(db);

    await expect(seed002Superadmin.run(db)).rejects.toThrow(
      /Missing required env.*SUPERADMIN_EMAIL/,
    );
  });

  it("should throw if SUPERADMIN_PASSWORD is missing", async () => {
    delete process.env.SUPERADMIN_PASSWORD;
    await seed001Rbac.run(db);

    await expect(seed002Superadmin.run(db)).rejects.toThrow(
      /Missing required env.*SUPERADMIN_PASSWORD/,
    );
  });

  it("should throw if RBAC seed has not run (superadmin role missing)", async () => {
    await expect(seed002Superadmin.run(db)).rejects.toThrow(
      "superadmin role not found",
    );
  });

  it("should default SUPERADMIN_NAME to 'Superadmin' when not set", async () => {
    delete process.env.SUPERADMIN_NAME;
    await runBothSeeds();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    expect(user!.name).toBe("Superadmin");
  });
});
