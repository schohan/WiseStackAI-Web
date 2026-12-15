import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { setupTestDb, teardownTestDb } from "../helpers/mongodb.js";
import {
  PERMISSION_DEFINITIONS,
  ROLE_DEFINITIONS,
} from "../../lib/modules/rbac/rbac.schema.js";
import { API_KEYS_COLLECTION } from "../../lib/modules/api-key/api-key.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../lib/modules/organization/organization.schema.js";
import { AUDIT_LOGS_COLLECTION } from "../../lib/modules/audit/audit.schema.js";
import { SYSTEM_CONFIG_COLLECTION } from "../../lib/modules/system-config/system-config.schema.js";
import { withRequestContext } from "../../lib/request-context.js";

const mockGetSession = vi.fn();

vi.mock("../../lib/auth", () => ({
  getAuth: () => ({ api: { getSession: mockGetSession } }),
}));

let db: Db;
vi.mock("../../lib/db-config", () => ({
  getMongoDb: () => db,
}));

import { requireAuth, type AuthSession } from "../../lib/middleware/auth.js";
import { requirePermission } from "../../lib/middleware/rbac.js";
import { ApiKeyService } from "../../lib/modules/api-key/api-key.service.js";
import {
  ApiKeyPermissionEscalationError,
  ApiKeySystemScopeError,
} from "../../lib/modules/api-key/api-key.schema.js";

const userId = new ObjectId();
const orgA = new ObjectId();
const orgB = new ObjectId();

function rawKey(suffix: string): string {
  return `wsk_${suffix.padEnd(32, "a").slice(0, 32)}`;
}

async function insertKey(options: {
  raw: string;
  orgId: ObjectId;
  permissions: string[];
  status?: "active" | "revoked" | "expired";
  expiresAt?: Date;
}) {
  await db.collection(API_KEYS_COLLECTION).insertOne({
    _id: new ObjectId(),
    organizationId: options.orgId,
    prefix: options.raw.slice(0, 8),
    hashedKey: createHash("sha256").update(options.raw).digest("hex"),
    label: "test",
    scope: "organization",
    permissions: options.permissions,
    createdBy: userId,
    status: options.status ?? "active",
    createdAt: new Date(),
    ...(options.expiresAt ? { expiresAt: options.expiresAt } : {}),
  });
}

async function seedOrg(id: ObjectId, enableApiAccess: boolean) {
  await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: id,
    name: "Org",
    slug: id.toString(),
    ownerId: userId,
    plan: enableApiAccess ? "starter" : "free",
    settings: {},
    featureFlags: { enableApiAccess },
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

beforeAll(async () => {
  db = await setupTestDb();
  const permDocs = PERMISSION_DEFINITIONS.map((permission) => ({
    _id: new ObjectId(),
    key: permission.key,
    description: permission.description,
    createdAt: new Date(),
  }));
  await db.collection("permissions").insertMany(permDocs);
  const permMap = new Map(permDocs.map((permission) => [permission.key, permission._id]));
  const roleDocs = ROLE_DEFINITIONS.map((role) => ({
    _id: new ObjectId(),
    name: role.name,
    scope: role.scope,
    description: role.description,
    isSystem: true,
    createdAt: new Date(),
  }));
  await db.collection("roles").insertMany(roleDocs);
  const roleMap = new Map(roleDocs.map((role) => [role.name, role._id]));
  const limitedRoleId = new ObjectId();
  await db.collection("roles").insertOne({
    _id: limitedRoleId,
    name: "reader_only",
    scope: "organization",
    description: "read",
    isSystem: false,
    createdAt: new Date(),
  });
  const rolePermissions = [];
  for (const role of ROLE_DEFINITIONS) {
    for (const key of role.permissions) {
      rolePermissions.push({ roleId: roleMap.get(role.name), permissionId: permMap.get(key) });
    }
  }
  rolePermissions.push({
    roleId: limitedRoleId,
    permissionId: permMap.get("quickCompare.read"),
  });
  await db.collection("rolePermissions").insertMany(rolePermissions);
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue(null);
  await db.collection("memberships").deleteMany({});
  await db.collection(ORGANIZATIONS_COLLECTION).deleteMany({});
  await db.collection(API_KEYS_COLLECTION).deleteMany({});
  await db.collection(AUDIT_LOGS_COLLECTION).deleteMany({});
  await db.collection(SYSTEM_CONFIG_COLLECTION).deleteMany({});
  await seedOrg(orgA, true);
  await seedOrg(orgB, true);
});

async function asKey(raw: string, permission: "billing.view" | "quickCompare.run" | "quickCompare.read") {
  return withRequestContext(async () => {
    const session = await requireAuth(
      new Request("http://localhost/api/test", {
        headers: { authorization: `Bearer ${raw}` },
      }),
    );
    if (session instanceof Response) return session;
    return requirePermission(db, (session as AuthSession).user.id, orgA, permission);
  });
}

describe("machine API key access", () => {
  it("rejects unknown, revoked, and expired keys with 401", async () => {
    await insertKey({ raw: rawKey("revoked"), orgId: orgA, permissions: ["billing.view"], status: "revoked" });
    await insertKey({
      raw: rawKey("expired"),
      orgId: orgA,
      permissions: ["billing.view"],
      expiresAt: new Date(Date.now() - 1000),
    });

    for (const raw of [rawKey("missing"), rawKey("revoked"), rawKey("expired")]) {
      const result = await withRequestContext(() =>
        requireAuth(new Request("http://localhost/api/test", { headers: { authorization: `Bearer ${raw}` } })),
      );
      expect(result).toBeInstanceOf(Response);
      expect((result as Response).status).toBe(401);
    }
  });

  it("rejects a key used against another organization", async () => {
    const raw = rawKey("orga");
    await insertKey({ raw, orgId: orgB, permissions: ["billing.view"] });
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgA,
      teamId: null,
      roleId: (await db.collection("roles").findOne({ name: "org_admin" }))!._id,
      createdAt: new Date(),
    });
    const result = await asKey(raw, "billing.view");
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(403);
    expect(((await (result as Response).json()) as { code: string }).code).toBe("ORG_MISMATCH");
  });

  it("rejects a permission missing from the key", async () => {
    const raw = rawKey("nokeyperm");
    await insertKey({ raw, orgId: orgA, permissions: ["quickCompare.read"] });
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgA,
      teamId: null,
      roleId: (await db.collection("roles").findOne({ name: "org_admin" }))!._id,
      createdAt: new Date(),
    });
    const result = await asKey(raw, "quickCompare.run");
    expect((result as Response).status).toBe(403);
    expect(((await (result as Response).json()) as { code: string }).code).toBe("KEY_PERMISSION_DENIED");
  });

  it("rejects a permission missing from the creator role", async () => {
    const raw = rawKey("norole");
    await insertKey({ raw, orgId: orgA, permissions: ["quickCompare.run"] });
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgA,
      teamId: null,
      roleId: (await db.collection("roles").findOne({ name: "reader_only" }))!._id,
      createdAt: new Date(),
    });
    const result = await asKey(raw, "quickCompare.run");
    expect((result as Response).status).toBe(403);
    expect(((await (result as Response).json()) as { code: string }).code).toBe("INSUFFICIENT_PERMISSION");
  });

  it("rejects keys when API access is disabled for the org, whatever organizations.featureFlags says", async () => {
    // A superadmin override turns it off; the org document's own copy still says true.
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableApiAccess",
      value: false,
      scope: "org",
      scopeId: orgA.toString(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection(ORGANIZATIONS_COLLECTION).updateOne(
      { _id: orgA },
      { $set: { "featureFlags.enableApiAccess": true } },
    );
    const raw = rawKey("noflag");
    await insertKey({ raw, orgId: orgA, permissions: ["billing.view"] });
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgA,
      teamId: null,
      roleId: (await db.collection("roles").findOne({ name: "org_admin" }))!._id,
      createdAt: new Date(),
    });
    const result = await asKey(raw, "billing.view");
    expect((result as Response).status).toBe(403);
    expect(((await (result as Response).json()) as { code: string }).code).toBe("API_ACCESS_DISABLED");
  });

  it("allows a cookie session without a key permission list", async () => {
    mockGetSession.mockResolvedValue({
      session: { id: "s", userId: userId.toString(), expiresAt: new Date(), token: "t", createdAt: new Date(), updatedAt: new Date() },
      user: { id: userId.toString(), email: "a@b.c", name: "A", emailVerified: true, createdAt: new Date(), updatedAt: new Date() },
    });
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgA,
      teamId: null,
      roleId: (await db.collection("roles").findOne({ name: "org_admin" }))!._id,
      createdAt: new Date(),
    });
    const result = await withRequestContext(async () => {
      const session = await requireAuth(new Request("http://localhost/api/test", { headers: { cookie: "session=1" } }));
      if (session instanceof Response) return session;
      return requirePermission(db, session.user.id, orgA, "billing.view");
    });
    expect(result).not.toBeInstanceOf(Response);
  });

  it("writes one audit row that does not contain the raw key", async () => {
    const raw = rawKey("auditme");
    await insertKey({ raw, orgId: orgA, permissions: ["billing.view"] });
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgA,
      teamId: null,
      roleId: (await db.collection("roles").findOne({ name: "org_admin" }))!._id,
      createdAt: new Date(),
    });
    const result = await asKey(raw, "billing.view");
    expect(result).not.toBeInstanceOf(Response);
    const rows = await db.collection(AUDIT_LOGS_COLLECTION).find({}).toArray();
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0])).not.toContain("wsk_");
    expect(rows[0].action).toBe("apikey.use");
  });

  it("rejects system scope and permissions the creator does not hold", async () => {
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgA,
      teamId: null,
      roleId: (await db.collection("roles").findOne({ name: "org_admin" }))!._id,
      createdAt: new Date(),
    });
    const service = new ApiKeyService(db, orgA);
    const ctx = { headers: new Headers(), actorId: userId };
    await expect(
      service.createApiKey(
        { label: "sys", scope: "system", permissions: ["billing.view"] },
        ctx,
      ),
    ).rejects.toBeInstanceOf(ApiKeySystemScopeError);
    await expect(
      service.createApiKey(
        { label: "esc", scope: "organization", permissions: ["model.browse"] },
        ctx,
      ),
    ).rejects.toBeInstanceOf(ApiKeyPermissionEscalationError);
  });
});
