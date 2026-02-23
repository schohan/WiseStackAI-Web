import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import type { Db } from "mongodb";
import { verifyPassword } from "better-auth/crypto";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema.js";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { seed001Rbac } from "../../../lib/db/seeds/001-rbac.js";
import { seed002Superadmin } from "../../../lib/db/seeds/002-superadmin.js";
import {
  resetSuperadminPassword,
  UserNotFoundError,
  CredentialAccountNotFoundError,
} from "../../../lib/db/reset-superadmin-password.core.js";

const TEST_EMAIL = "testadmin@wisestackai.test";
const TEST_PASSWORD = "SuperSecure!Pass123";
const TEST_NAME = "Test Superadmin";
const NEW_PASSWORD = "BrandNew!Pass456";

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

async function seedSuperadmin(): Promise<void> {
  await seed001Rbac.run(db);
  await seed002Superadmin.run(db);
}

// ── Core password update ────────────────────────────────────────────

describe("superadmin password reset", () => {
  it("should update the stored password hash", async () => {
    await seedSuperadmin();

    await resetSuperadminPassword(db, TEST_EMAIL, NEW_PASSWORD);

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const account = await db.collection(AUTH_COLLECTIONS.accounts).findOne({
      userId: user!._id.toString(),
      providerId: "credential",
    });

    const oldValid = await verifyPassword({
      hash: account!.password as string,
      password: TEST_PASSWORD,
    });
    expect(oldValid).toBe(false);

    const newValid = await verifyPassword({
      hash: account!.password as string,
      password: NEW_PASSWORD,
    });
    expect(newValid).toBe(true);
  });

  it("should not store the new password in plain text", async () => {
    await seedSuperadmin();

    await resetSuperadminPassword(db, TEST_EMAIL, NEW_PASSWORD);

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const account = await db.collection(AUTH_COLLECTIONS.accounts).findOne({
      userId: user!._id.toString(),
      providerId: "credential",
    });

    expect(account!.password).not.toBe(NEW_PASSWORD);
  });

  it("should update the account's updatedAt timestamp", async () => {
    await seedSuperadmin();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const accountBefore = await db.collection(AUTH_COLLECTIONS.accounts).findOne({
      userId: user!._id.toString(),
      providerId: "credential",
    });
    const updatedAtBefore = accountBefore!.updatedAt as Date;

    await resetSuperadminPassword(db, TEST_EMAIL, NEW_PASSWORD);

    const accountAfter = await db.collection(AUTH_COLLECTIONS.accounts).findOne({
      userId: user!._id.toString(),
      providerId: "credential",
    });
    const updatedAtAfter = accountAfter!.updatedAt as Date;

    expect(updatedAtAfter.getTime()).toBeGreaterThanOrEqual(
      updatedAtBefore.getTime(),
    );
  });

  it("should not modify the user document", async () => {
    await seedSuperadmin();

    const userBefore = await db
      .collection(AUTH_COLLECTIONS.users)
      .findOne({ email: TEST_EMAIL });

    await resetSuperadminPassword(db, TEST_EMAIL, NEW_PASSWORD);

    const userAfter = await db
      .collection(AUTH_COLLECTIONS.users)
      .findOne({ email: TEST_EMAIL });

    expect(userAfter!.name).toBe(userBefore!.name);
    expect(userAfter!.email).toBe(userBefore!.email);
    expect(userAfter!.updatedAt.getTime()).toBe(
      userBefore!.updatedAt.getTime(),
    );
  });
});

// ── Repeatable resets ───────────────────────────────────────────────

describe("repeated password resets", () => {
  it("should allow resetting the password multiple times", async () => {
    await seedSuperadmin();

    const secondPassword = "Second!Pass789";
    await resetSuperadminPassword(db, TEST_EMAIL, NEW_PASSWORD);
    await resetSuperadminPassword(db, TEST_EMAIL, secondPassword);

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    const account = await db.collection(AUTH_COLLECTIONS.accounts).findOne({
      userId: user!._id.toString(),
      providerId: "credential",
    });

    const firstStillValid = await verifyPassword({
      hash: account!.password as string,
      password: NEW_PASSWORD,
    });
    expect(firstStillValid).toBe(false);

    const secondValid = await verifyPassword({
      hash: account!.password as string,
      password: secondPassword,
    });
    expect(secondValid).toBe(true);
  });
});

// ── Audit log ───────────────────────────────────────────────────────

describe("password reset audit log", () => {
  it("should log the reset event with action 'superadmin.password-reset'", async () => {
    await seedSuperadmin();

    await resetSuperadminPassword(db, TEST_EMAIL, NEW_PASSWORD);

    const auditEntry = await db.collection("auditLogs").findOne({
      action: "superadmin.password-reset",
    });

    expect(auditEntry).not.toBeNull();
    expect(auditEntry!.actor.type).toBe("system");
    expect(auditEntry!.resourceType).toBe("user");
    expect(auditEntry!.after.email).toBe(TEST_EMAIL);
    expect(auditEntry!.timestamp).toBeInstanceOf(Date);
  });

  it("should never log the password in the audit entry", async () => {
    await seedSuperadmin();

    await resetSuperadminPassword(db, TEST_EMAIL, NEW_PASSWORD);

    const auditEntry = await db.collection("auditLogs").findOne({
      action: "superadmin.password-reset",
    });

    const auditJson = JSON.stringify(auditEntry);
    expect(auditJson).not.toContain(NEW_PASSWORD);
    expect(auditJson).not.toContain(TEST_PASSWORD);
  });

  it("should create a new audit entry for each reset", async () => {
    await seedSuperadmin();

    await resetSuperadminPassword(db, TEST_EMAIL, NEW_PASSWORD);
    await resetSuperadminPassword(db, TEST_EMAIL, "Another!Pass999");

    const logs = await db
      .collection("auditLogs")
      .find({ action: "superadmin.password-reset" })
      .toArray();
    expect(logs).toHaveLength(2);
  });
});

// ── Error handling ──────────────────────────────────────────────────

describe("password reset error handling", () => {
  it("should throw UserNotFoundError when user does not exist", async () => {
    await expect(
      resetSuperadminPassword(db, "nonexistent@test.com", NEW_PASSWORD),
    ).rejects.toThrow(UserNotFoundError);
  });

  it("should throw CredentialAccountNotFoundError when account is missing", async () => {
    await seedSuperadmin();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    await db.collection(AUTH_COLLECTIONS.accounts).deleteMany({
      userId: user!._id.toString(),
    });

    await expect(
      resetSuperadminPassword(db, TEST_EMAIL, NEW_PASSWORD),
    ).rejects.toThrow(CredentialAccountNotFoundError);
  });

  it("should not create an audit log when user is not found", async () => {
    try {
      await resetSuperadminPassword(db, "nonexistent@test.com", NEW_PASSWORD);
    } catch {
      // expected
    }

    const logs = await db
      .collection("auditLogs")
      .find({ action: "superadmin.password-reset" })
      .toArray();
    expect(logs).toHaveLength(0);
  });

  it("should not create an audit log when credential account is missing", async () => {
    await seedSuperadmin();

    const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
    await db.collection(AUTH_COLLECTIONS.accounts).deleteMany({
      userId: user!._id.toString(),
    });

    try {
      await resetSuperadminPassword(db, TEST_EMAIL, NEW_PASSWORD);
    } catch {
      // expected
    }

    const logs = await db
      .collection("auditLogs")
      .find({ action: "superadmin.password-reset" })
      .toArray();
    expect(logs).toHaveLength(0);
  });
});
