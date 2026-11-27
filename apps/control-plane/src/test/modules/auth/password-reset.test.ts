import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { verifyPassword } from "better-auth/crypto";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema.js";
import { MembershipService } from "../../../lib/modules/membership/membership.service.js";
import { notifyPasswordResetComplete } from "../../../lib/modules/auth/password.service.js";

let db: Db;

const testDbRef = { current: null as Db | null };
const authRef = { current: null as ReturnType<typeof betterAuth> | null };

const { sendPasswordChangedEmail, sendPasswordResetLinkEmail } = vi.hoisted(() => ({
  sendPasswordChangedEmail: vi.fn(async (_params: { to: string; changedAt: Date }) => {}),
  sendPasswordResetLinkEmail: vi.fn(async (_params: { to: string; resetUrl: string }) => {}),
}));

vi.mock("../../../lib/db-config", () => ({
  getMongoDb: () => {
    if (!testDbRef.current) throw new Error("Test db not set");
    return testDbRef.current;
  },
}));

vi.mock("../../../lib/auth", () => ({
  getAuth: () => {
    if (!authRef.current) throw new Error("Test auth not set");
    return authRef.current;
  },
  resetAuthInstance: () => {},
  getTrustedOrigins: () => ["http://localhost:4321"],
}));

vi.mock("../../../lib/shared/email/password-email", () => ({
  sendPasswordChangedEmail,
  sendPasswordResetLinkEmail,
}));

const ORIGINAL_PASSWORD = "TestPass!123";
const NEW_PASSWORD = "BrandNewSecret99";

beforeAll(async () => {
  db = await setupTestDb();
  testDbRef.current = db;
  authRef.current = betterAuth({
    baseURL: "http://localhost:4321",
    secret: "test-secret-for-vitest-only",
    database: mongodbAdapter(db, { usePlural: true }),
    emailAndPassword: {
      enabled: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendPasswordResetLinkEmail({ to: user.email, resetUrl: url });
      },
      onPasswordReset: async ({ user }, request) => {
        await notifyPasswordResetComplete(
          db,
          { id: user.id, email: user.email },
          request?.headers ?? new Headers(),
        );
      },
    },
  });
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  sendPasswordChangedEmail.mockClear();
  sendPasswordResetLinkEmail.mockClear();
});

function sessionCookie(response: Response): string {
  const cookies = response.headers.getSetCookie?.() ?? [];
  return cookies
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function signUp(email: string, name = "Test User") {
  const auth = authRef.current;
  if (!auth) throw new Error("Test auth not set");
  const response = await auth.api.signUpEmail({
    body: { email, password: ORIGINAL_PASSWORD, name },
    asResponse: true,
  });
  const cookie = sessionCookie(response);
  const payload = (await response.json()) as { user: { id: string; email: string } };
  if (!response.ok) {
    throw new Error(`sign-up failed for ${email}`);
  }
  return { userId: payload.user.id, email, cookie };
}

async function seedOrgAccess() {
  const orgId = new ObjectId();
  await db.collection("organizations").insertOne({
    _id: orgId,
    name: "Test Org",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const managePermissionId = new ObjectId();
  await db.collection("permissions").insertOne({
    _id: managePermissionId,
    key: "member.manage",
  });

  const orgAdminRoleId = new ObjectId();
  const orgMemberRoleId = new ObjectId();
  const superadminRoleId = new ObjectId();
  await db.collection("roles").insertMany([
    { _id: orgAdminRoleId, name: "org_admin", scope: "organization" },
    { _id: orgMemberRoleId, name: "org_member", scope: "organization" },
    { _id: superadminRoleId, name: "superadmin", scope: "system" },
  ]);
  await db.collection("rolePermissions").insertOne({
    roleId: orgAdminRoleId,
    permissionId: managePermissionId,
  });

  return { orgId, orgAdminRoleId, orgMemberRoleId, superadminRoleId };
}

async function addMembership(userId: string, orgId: ObjectId, roleId: ObjectId) {
  const inserted = await db.collection("memberships").insertOne({
    userId: new ObjectId(userId),
    organizationId: orgId,
    teamId: null,
    roleId,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return inserted.insertedId;
}

async function credentialHash(userId: string): Promise<string> {
  const account = await db.collection(AUTH_COLLECTIONS.accounts).findOne({
    providerId: "credential",
    userId: { $in: [userId, new ObjectId(userId)] },
  });
  return String(account?.password ?? "");
}

function post(
  path: string,
  body: unknown,
  cookie?: string,
): Request {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cookie) headers.set("cookie", cookie);
  return new Request(`http://localhost:4321${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("POST /api/user/password", () => {
  it("updates the credential hash when the current password matches", async () => {
    const user = await signUp("self@example.com");
    const before = await credentialHash(user.userId);
    const { POST } = await import("../../../pages/api/user/password.js");

    const res = await POST({
      request: post("/api/user/password", {
        currentPassword: ORIGINAL_PASSWORD,
        newPassword: NEW_PASSWORD,
      }, user.cookie),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(200);
    const after = await credentialHash(user.userId);
    expect(after).not.toBe(before);
    expect(await verifyPassword({ hash: after, password: NEW_PASSWORD })).toBe(true);
    expect(sendPasswordChangedEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "self@example.com" }),
    );

    const logs = await db.collection("auditLogs").find({ action: "auth.password_change" }).toArray();
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs)).not.toContain(NEW_PASSWORD);
    expect(logs[0]?.after).toEqual({ mode: "self" });
  });

  it("does not change the hash when the current password is wrong", async () => {
    const user = await signUp("wrong@example.com");
    const before = await credentialHash(user.userId);
    const { POST } = await import("../../../pages/api/user/password.js");

    const res = await POST({
      request: post("/api/user/password", {
        currentPassword: "not-the-password",
        newPassword: NEW_PASSWORD,
      }, user.cookie),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("INVALID_PASSWORD");
    expect(await credentialHash(user.userId)).toBe(before);
    expect(sendPasswordChangedEmail).not.toHaveBeenCalled();
  });

  it("rejects an OAuth-only user", async () => {
    const user = await signUp("oauth-self@example.com");
    await db.collection(AUTH_COLLECTIONS.accounts).deleteMany({
      providerId: "credential",
      userId: { $in: [user.userId, new ObjectId(user.userId)] },
    });
    const { POST } = await import("../../../pages/api/user/password.js");

    const res = await POST({
      request: post("/api/user/password", {
        currentPassword: ORIGINAL_PASSWORD,
        newPassword: NEW_PASSWORD,
      }, user.cookie),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe("CREDENTIAL_ACCOUNT_REQUIRED");
    expect(await db.collection(AUTH_COLLECTIONS.accounts).countDocuments({ providerId: "credential" })).toBe(0);
  });
});

describe("POST /api/orgs/:orgId/members/:memberId/password", () => {
  async function callAdmin(
    orgId: ObjectId,
    memberId: ObjectId,
    cookie: string,
    body: unknown,
  ) {
    const { POST } = await import(
      "../../../pages/api/orgs/[orgId]/members/[memberId]/password.js"
    );
    return POST({
      params: { orgId: orgId.toString(), memberId: memberId.toString() },
      request: post(
        `/api/orgs/${orgId.toString()}/members/${memberId.toString()}/password`,
        body,
        cookie,
      ),
    } as unknown as import("astro").APIContext);
  }

  it("lets an org admin set a member password and notify them", async () => {
    const access = await seedOrgAccess();
    const admin = await signUp("admin@example.com", "Admin");
    const member = await signUp("member@example.com", "Member");
    await addMembership(admin.userId, access.orgId, access.orgAdminRoleId);
    const memberId = await addMembership(member.userId, access.orgId, access.orgMemberRoleId);
    await db.collection(AUTH_COLLECTIONS.sessions).insertOne({
      userId: new ObjectId(member.userId),
      token: "member-session",
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await callAdmin(access.orgId, memberId, admin.cookie, {
      mode: "set",
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(200);
    const hash = await credentialHash(member.userId);
    expect(await verifyPassword({ hash, password: NEW_PASSWORD })).toBe(true);
    expect(await verifyPassword({ hash, password: ORIGINAL_PASSWORD })).toBe(false);
    expect(
      await db.collection(AUTH_COLLECTIONS.sessions).countDocuments({ token: "member-session" }),
    ).toBe(0);
    expect(sendPasswordChangedEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "member@example.com" }),
    );

    const logs = await db.collection("auditLogs").find({ action: "auth.password_change" }).toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]?.after).toEqual({ mode: "admin_set" });
    expect(JSON.stringify(logs)).not.toContain(NEW_PASSWORD);
  });

  it("rejects setting a password for an OAuth-only member", async () => {
    const access = await seedOrgAccess();
    const admin = await signUp("admin2@example.com", "Admin");
    await addMembership(admin.userId, access.orgId, access.orgAdminRoleId);

    const oauthUserId = new ObjectId();
    await db.collection(AUTH_COLLECTIONS.users).insertOne({
      _id: oauthUserId,
      email: "oauth-member@example.com",
      name: "OAuth Member",
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection(AUTH_COLLECTIONS.accounts).insertOne({
      userId: oauthUserId,
      providerId: "google",
      accountId: "google-oauth",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const memberId = await addMembership(oauthUserId.toString(), access.orgId, access.orgMemberRoleId);

    const setRes = await callAdmin(access.orgId, memberId, admin.cookie, {
      mode: "set",
      newPassword: NEW_PASSWORD,
    });
    expect(setRes.status).toBe(409);
    expect((await setRes.json()).code).toBe("CREDENTIAL_ACCOUNT_REQUIRED");

    const linkRes = await callAdmin(access.orgId, memberId, admin.cookie, { mode: "link" });
    expect(linkRes.status).toBe(409);
    expect(sendPasswordResetLinkEmail).not.toHaveBeenCalled();
    expect(
      await db.collection(AUTH_COLLECTIONS.accounts).countDocuments({ providerId: "credential" }),
    ).toBe(1);
  });

  it("returns 403 for a member without member.manage", async () => {
    const access = await seedOrgAccess();
    const actor = await signUp("viewer@example.com", "Viewer");
    const member = await signUp("target@example.com", "Target");
    await addMembership(actor.userId, access.orgId, access.orgMemberRoleId);
    const memberId = await addMembership(member.userId, access.orgId, access.orgMemberRoleId);

    const res = await callAdmin(access.orgId, memberId, actor.cookie, {
      mode: "set",
      newPassword: NEW_PASSWORD,
    });
    expect(res.status).toBe(403);
    expect(await verifyPassword({
      hash: await credentialHash(member.userId),
      password: ORIGINAL_PASSWORD,
    })).toBe(true);
  });

  it("stops an org admin from resetting a superadmin", async () => {
    const access = await seedOrgAccess();
    const admin = await signUp("org-admin@example.com", "Org Admin");
    const superadmin = await signUp("root@example.com", "Root");
    await addMembership(admin.userId, access.orgId, access.orgAdminRoleId);
    const superadminMemberId = await addMembership(
      superadmin.userId,
      access.orgId,
      access.superadminRoleId,
    );

    const res = await callAdmin(access.orgId, superadminMemberId, admin.cookie, {
      mode: "set",
      newPassword: NEW_PASSWORD,
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe("SUPERADMIN_PROTECTED");
    expect(await verifyPassword({
      hash: await credentialHash(superadmin.userId),
      password: ORIGINAL_PASSWORD,
    })).toBe(true);
  });

  it("rejects resetting your own password through the member route", async () => {
    const access = await seedOrgAccess();
    const admin = await signUp("self-admin@example.com", "Admin");
    const memberId = await addMembership(admin.userId, access.orgId, access.orgAdminRoleId);

    const res = await callAdmin(access.orgId, memberId, admin.cookie, {
      mode: "set",
      newPassword: NEW_PASSWORD,
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("USE_OWN_PASSWORD_CHANGE");
  });

  it("emails a reset link and notifies the user after they choose a password", async () => {
    const access = await seedOrgAccess();
    const admin = await signUp("link-admin@example.com", "Admin");
    const member = await signUp("link-member@example.com", "Member");
    await addMembership(admin.userId, access.orgId, access.orgAdminRoleId);
    const memberId = await addMembership(member.userId, access.orgId, access.orgMemberRoleId);

    const res = await callAdmin(access.orgId, memberId, admin.cookie, { mode: "link" });
    expect(res.status).toBe(200);
    expect(sendPasswordResetLinkEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "link-member@example.com",
        resetUrl: expect.stringContaining("reset-password"),
      }),
    );

    const requested = await db
      .collection("auditLogs")
      .find({ action: "auth.password_reset_requested" })
      .toArray();
    expect(requested).toHaveLength(1);
    expect(JSON.stringify(requested)).not.toContain(NEW_PASSWORD);

    const verification = await db.collection(AUTH_COLLECTIONS.verifications).findOne({
      identifier: { $regex: "^reset-password:" },
    });
    expect(verification).not.toBeNull();
    const token = String(verification?.identifier).replace("reset-password:", "");
    const auth = authRef.current;
    if (!auth) throw new Error("Test auth not set");
    await auth.api.resetPassword({
      body: { newPassword: NEW_PASSWORD, token },
    });

    expect(await verifyPassword({
      hash: await credentialHash(member.userId),
      password: NEW_PASSWORD,
    })).toBe(true);
    expect(sendPasswordChangedEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "link-member@example.com" }),
    );
    const completed = await db.collection("auditLogs").find({ action: "auth.password_reset" }).toArray();
    expect(completed).toHaveLength(1);
    expect(JSON.stringify(completed)).not.toContain(NEW_PASSWORD);
  });
});

describe("listOrgMembers hasCredential", () => {
  it("is false for OAuth-only members", async () => {
    const access = await seedOrgAccess();
    const passwordUser = await signUp("password-list@example.com", "Password");
    await addMembership(passwordUser.userId, access.orgId, access.orgMemberRoleId);

    const oauthUserId = new ObjectId();
    await db.collection(AUTH_COLLECTIONS.users).insertOne({
      _id: oauthUserId,
      email: "oauth-list@example.com",
      name: "OAuth",
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection(AUTH_COLLECTIONS.accounts).insertOne({
      userId: oauthUserId,
      providerId: "github",
      accountId: "github-oauth",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await addMembership(oauthUserId.toString(), access.orgId, access.orgMemberRoleId);

    const service = new MembershipService(db, access.orgId);
    const { members } = await service.listOrgMembers({ limit: 20, offset: 0 });
    const oauth = members.find((member) => member.user.email === "oauth-list@example.com");
    const password = members.find((member) => member.user.email === "password-list@example.com");
    expect(oauth?.hasCredential).toBe(false);
    expect(password?.hasCredential).toBe(true);
  });
});
