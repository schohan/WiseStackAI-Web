import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../helpers/mongodb.js";
import {
  PERMISSION_DEFINITIONS,
  ROLE_DEFINITIONS,
  type PermissionKey,
} from "../../lib/modules/rbac/rbac.schema.js";

// ── Mock Better Auth for auth middleware tests ──────────────────────

const mockGetSession = vi.fn();

vi.mock("../../lib/auth", () => ({
  getAuth: () => ({
    api: { getSession: mockGetSession },
  }),
}));

import { requireAuth, optionalAuth } from "../../lib/middleware/auth.js";
import {
  requirePermission,
  requireSuperadmin,
} from "../../lib/middleware/rbac.js";
import { resolveTenantContext } from "../../lib/middleware/tenant-context.js";
import {
  checkRateLimit,
  resetRateLimits,
} from "../../lib/middleware/rate-limiter.js";
import { logAudit } from "../../lib/middleware/audit.js";

// ── Helpers ─────────────────────────────────────────────────────────

let db: Db;

const TEST_USER_OID = new ObjectId();

const FAKE_SESSION = {
  session: {
    id: "sess-1",
    userId: TEST_USER_OID.toString(),
    expiresAt: new Date(Date.now() + 86_400_000),
    token: "tok-1",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  user: {
    id: TEST_USER_OID.toString(),
    email: "test@example.com",
    name: "Test User",
    image: null,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
};

function makeRequest(headers?: Record<string, string>): Request {
  return new Request("http://localhost/api/test", {
    headers: new Headers(headers),
  });
}

async function parseBody(response: Response): Promise<{ error: string; code: string }> {
  return response.json();
}

let roleMap: Map<string, ObjectId>;
let permMap: Map<string, ObjectId>;

async function seedRbacData(testDb: Db) {
  const permDocs = PERMISSION_DEFINITIONS.map((p) => ({
    _id: new ObjectId(),
    key: p.key,
    description: p.description,
    createdAt: new Date(),
  }));
  await testDb.collection("permissions").insertMany(permDocs);
  permMap = new Map(permDocs.map((p) => [p.key, p._id]));

  const roleDocs = ROLE_DEFINITIONS.map((r) => ({
    _id: new ObjectId(),
    name: r.name,
    scope: r.scope,
    description: r.description,
    isSystem: true,
    createdAt: new Date(),
  }));
  await testDb.collection("roles").insertMany(roleDocs);
  roleMap = new Map(roleDocs.map((r) => [r.name, r._id]));

  const rpDocs: Array<{ roleId: ObjectId; permissionId: ObjectId }> = [];
  for (const role of ROLE_DEFINITIONS) {
    const roleId = roleMap.get(role.name)!;
    for (const permKey of role.permissions) {
      rpDocs.push({ roleId, permissionId: permMap.get(permKey)! });
    }
  }
  await testDb.collection("rolePermissions").insertMany(rpDocs);
}

// ── Setup / Teardown ────────────────────────────────────────────────

beforeAll(async () => {
  db = await setupTestDb();
  await seedRbacData(db);
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  resetRateLimits();
  await db.collection("memberships").deleteMany({});
  await db.collection("organizations").deleteMany({});
});

// ═══════════════════════════════════════════════════════════════════
//  Auth Middleware
// ═══════════════════════════════════════════════════════════════════

describe("requireAuth", () => {
  it("should return session when valid session headers are present", async () => {
    mockGetSession.mockResolvedValueOnce(FAKE_SESSION);

    const result = await requireAuth(
      makeRequest({ cookie: "session=valid-token" }),
    );

    expect(result).not.toBeInstanceOf(Response);
    const session = result as typeof FAKE_SESSION;
    expect(session.user.id).toBe(TEST_USER_OID.toString());
    expect(session.user.email).toBe("test@example.com");
    expect(session.session.id).toBe("sess-1");
  });

  it("should return 401 when no session exists", async () => {
    mockGetSession.mockResolvedValueOnce(null);

    const result = await requireAuth(makeRequest());

    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(401);
    const body = await parseBody(response);
    expect(body.code).toBe("AUTH_REQUIRED");
  });

  it("should return 401 when getSession throws", async () => {
    mockGetSession.mockRejectedValueOnce(new Error("DB down"));

    const result = await requireAuth(makeRequest());

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(401);
  });
});

describe("optionalAuth", () => {
  it("should return session when valid", async () => {
    mockGetSession.mockResolvedValueOnce(FAKE_SESSION);

    const result = await optionalAuth(
      makeRequest({ cookie: "session=valid" }),
    );

    expect(result).not.toBeNull();
    expect(result!.user.id).toBe(TEST_USER_OID.toString());
  });

  it("should return null when no session exists", async () => {
    mockGetSession.mockResolvedValueOnce(null);

    const result = await optionalAuth(makeRequest());

    expect(result).toBeNull();
  });

  it("should return null when getSession throws", async () => {
    mockGetSession.mockRejectedValueOnce(new Error("DB down"));

    const result = await optionalAuth(makeRequest());

    expect(result).toBeNull();
  });
});

// ═══════════════════════════════════════════════════════════════════
//  RBAC Middleware
// ═══════════════════════════════════════════════════════════════════

describe("requirePermission", () => {
  it("should pass for superadmin with any permission", async () => {
    const userId = new ObjectId();
    await db.collection("memberships").insertOne({
      userId,
      organizationId: null,
      teamId: null,
      roleId: roleMap.get("superadmin")!,
      createdAt: new Date(),
    });

    const orgId = new ObjectId();
    const result = await requirePermission(db, userId, orgId, "team.create");

    expect(result).not.toBeInstanceOf(Response);
    expect((result as { userId: ObjectId }).userId).toEqual(userId);
  });

  it("should pass for superadmin checking model.manage", async () => {
    const userId = new ObjectId();
    await db.collection("memberships").insertOne({
      userId,
      organizationId: null,
      teamId: null,
      roleId: roleMap.get("superadmin")!,
      createdAt: new Date(),
    });

    const result = await requirePermission(
      db,
      userId,
      new ObjectId(),
      "model.manage",
    );

    expect(result).not.toBeInstanceOf(Response);
  });

  it("should pass for org_member with model.browse", async () => {
    const userId = new ObjectId();
    const orgId = new ObjectId();
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgId,
      teamId: null,
      roleId: roleMap.get("org_member")!,
      createdAt: new Date(),
    });

    const result = await requirePermission(db, userId, orgId, "model.browse");

    expect(result).not.toBeInstanceOf(Response);
    expect((result as { userId: ObjectId }).userId).toEqual(userId);
  });

  it("should pass for org_member with team.create", async () => {
    const userId = new ObjectId();
    const orgId = new ObjectId();
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgId,
      teamId: null,
      roleId: roleMap.get("org_member")!,
      createdAt: new Date(),
    });

    const result = await requirePermission(db, userId, orgId, "team.create");

    expect(result).not.toBeInstanceOf(Response);
    expect((result as { userId: ObjectId }).userId).toEqual(userId);
  });

  it("should fail for org_member with team.manage", async () => {
    const userId = new ObjectId();
    const orgId = new ObjectId();
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgId,
      teamId: null,
      roleId: roleMap.get("org_member")!,
      createdAt: new Date(),
    });

    const result = await requirePermission(db, userId, orgId, "team.manage");

    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(403);
    const body = await parseBody(response);
    expect(body.code).toBe("INSUFFICIENT_PERMISSION");
  });

  it("should return 403 when user has no membership", async () => {
    const userId = new ObjectId();
    const orgId = new ObjectId();

    const result = await requirePermission(db, userId, orgId, "model.browse");

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(403);
    const body = await parseBody(result as Response);
    expect(body.code).toBe("NO_MEMBERSHIP");
  });

  it("should accept string IDs (auto-converts to ObjectId)", async () => {
    const userId = new ObjectId();
    const orgId = new ObjectId();
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgId,
      teamId: null,
      roleId: roleMap.get("org_member")!,
      createdAt: new Date(),
    });

    const result = await requirePermission(
      db,
      userId.toString(),
      orgId.toString(),
      "model.browse",
    );

    expect(result).not.toBeInstanceOf(Response);
  });

  it("should combine org-level and team-level membership permissions", async () => {
    const userId = new ObjectId();
    const orgId = new ObjectId();
    const teamId = new ObjectId();

    await db.collection("memberships").insertMany([
      {
        userId,
        organizationId: orgId,
        teamId: null,
        roleId: roleMap.get("org_member")!,
        createdAt: new Date(),
      },
      {
        userId,
        organizationId: orgId,
        teamId,
        roleId: roleMap.get("team_admin")!,
        createdAt: new Date(),
      },
    ]);

    const browseResult = await requirePermission(
      db,
      userId,
      orgId,
      "model.browse",
    );
    expect(browseResult).not.toBeInstanceOf(Response);

    const evalResult = await requirePermission(
      db,
      userId,
      orgId,
      "evaluation.run",
    );
    expect(evalResult).not.toBeInstanceOf(Response);
  });
});

describe("requireSuperadmin", () => {
  it("should pass for superadmin user", async () => {
    const userId = new ObjectId();
    await db.collection("memberships").insertOne({
      userId,
      organizationId: null,
      teamId: null,
      roleId: roleMap.get("superadmin")!,
      createdAt: new Date(),
    });

    const result = await requireSuperadmin(db, userId);

    expect(result).not.toBeInstanceOf(Response);
    expect((result as { userId: ObjectId }).userId).toEqual(userId);
  });

  it("should fail for non-superadmin user", async () => {
    const userId = new ObjectId();
    const orgId = new ObjectId();
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgId,
      teamId: null,
      roleId: roleMap.get("org_admin")!,
      createdAt: new Date(),
    });

    const result = await requireSuperadmin(db, userId);

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(403);
    const body = await parseBody(result as Response);
    expect(body.code).toBe("SUPERADMIN_REQUIRED");
  });

  it("should fail for user with no memberships at all", async () => {
    const result = await requireSuperadmin(db, new ObjectId());

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(403);
  });

  it("should accept string userId", async () => {
    const userId = new ObjectId();
    await db.collection("memberships").insertOne({
      userId,
      organizationId: null,
      teamId: null,
      roleId: roleMap.get("superadmin")!,
      createdAt: new Date(),
    });

    const result = await requireSuperadmin(db, userId.toString());

    expect(result).not.toBeInstanceOf(Response);
  });
});

// ═══════════════════════════════════════════════════════════════════
//  Tenant Context Middleware
// ═══════════════════════════════════════════════════════════════════

describe("resolveTenantContext", () => {
  const session = FAKE_SESSION as Parameters<typeof resolveTenantContext>[2];

  it("should return orgId when user has membership in the org", async () => {
    const orgId = new ObjectId();
    await db.collection("organizations").insertOne({
      _id: orgId,
      name: "Test Org",
      slug: "test-org",
      status: "active",
    });
    await db.collection("memberships").insertOne({
      userId: new ObjectId(session.user.id),
      organizationId: orgId,
      teamId: null,
      roleId: roleMap.get("org_member")!,
      createdAt: new Date(),
    });

    const result = await resolveTenantContext(
      db,
      { orgId: orgId.toString() },
      session,
    );

    expect(result).not.toBeInstanceOf(Response);
    expect((result as ObjectId).equals(orgId)).toBe(true);
  });

  it("should return 400 when orgId is missing from params", async () => {
    const result = await resolveTenantContext(db, {}, session);

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(400);
    const body = await parseBody(result as Response);
    expect(body.code).toBe("MISSING_ORG_ID");
  });

  it("should return 400 when orgId is not a valid ObjectId", async () => {
    const result = await resolveTenantContext(
      db,
      { orgId: "not-an-objectid" },
      session,
    );

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(400);
    const body = await parseBody(result as Response);
    expect(body.code).toBe("INVALID_ORG_ID");
  });

  it("should return 404 when organization does not exist", async () => {
    const result = await resolveTenantContext(
      db,
      { orgId: new ObjectId().toString() },
      session,
    );

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(404);
    const body = await parseBody(result as Response);
    expect(body.code).toBe("ORG_NOT_FOUND");
  });

  it("should return 403 when user has no membership in the org", async () => {
    const orgId = new ObjectId();
    await db.collection("organizations").insertOne({
      _id: orgId,
      name: "Other Org",
      slug: "other-org",
      status: "active",
    });

    const result = await resolveTenantContext(
      db,
      { orgId: orgId.toString() },
      session,
    );

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(403);
    const body = await parseBody(result as Response);
    expect(body.code).toBe("NO_ORG_MEMBERSHIP");
  });

  it("should allow superadmin to access any org", async () => {
    const orgId = new ObjectId();
    await db.collection("organizations").insertOne({
      _id: orgId,
      name: "Any Org",
      slug: "any-org",
      status: "active",
    });
    await db.collection("memberships").insertOne({
      userId: new ObjectId(session.user.id),
      organizationId: null,
      teamId: null,
      roleId: roleMap.get("superadmin")!,
      createdAt: new Date(),
    });

    const result = await resolveTenantContext(
      db,
      { orgId: orgId.toString() },
      session,
    );

    expect(result).not.toBeInstanceOf(Response);
    expect((result as ObjectId).equals(orgId)).toBe(true);
  });
});

// ═══════════════════════════════════════════════════════════════════
//  Rate Limiter
// ═══════════════════════════════════════════════════════════════════

describe("checkRateLimit", () => {
  it("should allow requests within the limit", () => {
    const result = checkRateLimit("org-1", "user-1");
    expect(result).toBeNull();
  });

  it("should return 429 when per-user limit is exceeded", () => {
    const opts = { maxRequestsPerUser: 3, windowMs: 60_000 };

    expect(checkRateLimit("org-1", "user-1", opts)).toBeNull();
    expect(checkRateLimit("org-1", "user-1", opts)).toBeNull();
    expect(checkRateLimit("org-1", "user-1", opts)).toBeNull();

    const result = checkRateLimit("org-1", "user-1", opts);
    expect(result).toBeInstanceOf(Response);
    expect(result!.status).toBe(429);
  });

  it("should return 429 when per-org limit is exceeded", () => {
    const opts = { maxRequestsPerOrg: 2, windowMs: 60_000 };

    expect(checkRateLimit("org-2", "user-a", opts)).toBeNull();
    expect(checkRateLimit("org-2", "user-b", opts)).toBeNull();

    const result = checkRateLimit("org-2", "user-c", opts);
    expect(result).toBeInstanceOf(Response);
    expect(result!.status).toBe(429);
  });

  it("should track orgs independently", () => {
    const opts = { maxRequestsPerOrg: 1, windowMs: 60_000 };

    expect(checkRateLimit("org-a", "user-1", opts)).toBeNull();
    expect(checkRateLimit("org-b", "user-1", opts)).toBeNull();

    expect(checkRateLimit("org-a", "user-1", opts)).toBeInstanceOf(Response);
    expect(checkRateLimit("org-b", "user-1", opts)).toBeInstanceOf(Response);
  });

  it("should reset after window expires", async () => {
    const opts = { maxRequestsPerUser: 1, windowMs: 50 };

    expect(checkRateLimit("org-x", "user-x", opts)).toBeNull();
    expect(checkRateLimit("org-x", "user-x", opts)).toBeInstanceOf(Response);

    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(checkRateLimit("org-x", "user-x", opts)).toBeNull();
  });

  it("should clear all limits on resetRateLimits()", () => {
    const opts = { maxRequestsPerUser: 1, windowMs: 60_000 };

    expect(checkRateLimit("org-r", "user-r", opts)).toBeNull();
    expect(checkRateLimit("org-r", "user-r", opts)).toBeInstanceOf(Response);

    resetRateLimits();

    expect(checkRateLimit("org-r", "user-r", opts)).toBeNull();
  });
});

// ═══════════════════════════════════════════════════════════════════
//  Audit Middleware
// ═══════════════════════════════════════════════════════════════════

describe("logAudit", () => {
  it("should insert an audit log entry and return it with _id and timestamp", async () => {
    const orgId = new ObjectId();
    const userId = new ObjectId();
    const resourceId = new ObjectId();

    const result = await logAudit(db, {
      organizationId: orgId,
      actor: { userId, type: "user" },
      action: "team.create",
      resourceType: "team",
      resourceId,
      before: null,
      after: { name: "Engineering" },
      metadata: {
        ip: "127.0.0.1",
        userAgent: "vitest",
        correlationId: "test-corr-1",
      },
    });

    expect(result._id).toBeInstanceOf(ObjectId);
    expect(result.timestamp).toBeInstanceOf(Date);
    expect(result.action).toBe("team.create");
    expect(result.organizationId).toEqual(orgId);

    const doc = await db
      .collection("auditLogs")
      .findOne({ _id: result._id });
    expect(doc).not.toBeNull();
    expect(doc!.action).toBe("team.create");
  });

  it("should support system-level entries with null organizationId", async () => {
    const result = await logAudit(db, {
      organizationId: null,
      actor: { userId: null, type: "system" },
      action: "system.config_update",
      resourceType: "systemConfig",
      resourceId: null,
      before: null,
      after: { key: "maintenance", value: true },
      metadata: {
        ip: "internal",
        userAgent: "worker",
        correlationId: "sys-1",
      },
    });

    expect(result.organizationId).toBeNull();
    expect(result.actor.type).toBe("system");
  });
});
