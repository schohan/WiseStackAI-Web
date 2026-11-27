import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema.js";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import {
  listOrganizations,
  getOrganizationDetail,
  getPlatformHealth,
  listUsers,
  runAllMigrations,
  runAllSeeds,
} from "../../../lib/modules/admin/admin.service.js";

let db: Db;

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

// ── Helpers ──────────────────────────────────────────────────────────

function makeOrg(overrides?: Record<string, unknown>) {
  return {
    _id: new ObjectId(),
    name: "Test Org",
    slug: "test-org",
    status: "active",
    plan: "team",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeMembership(orgId: ObjectId, overrides?: Record<string, unknown>) {
  return {
    _id: new ObjectId(),
    userId: new ObjectId(),
    organizationId: orgId,
    teamId: null,
    roleId: new ObjectId(),
    createdAt: new Date(),
    ...overrides,
  };
}

// ── listOrganizations ────────────────────────────────────────────────

describe("listOrganizations()", () => {
  it("should return an empty list when no organizations exist", async () => {
    const result = await listOrganizations(db, { limit: 50, offset: 0 });

    expect(result.organizations).toHaveLength(0);
    expect(result.total).toBe(0);
  });

  it("should return organizations with member counts", async () => {
    const org = makeOrg();
    await db.collection("organizations").insertOne(org);
    await db.collection("memberships").insertMany([
      makeMembership(org._id),
      makeMembership(org._id),
    ]);

    const result = await listOrganizations(db, { limit: 50, offset: 0 });

    expect(result.organizations).toHaveLength(1);
    expect(result.total).toBe(1);
    expect(result.organizations[0].name).toBe("Test Org");
    expect(result.organizations[0].memberCount).toBe(2);
    expect(result.organizations[0].plan).toBe("team");
  });

  it("should include billing status when a billing account exists", async () => {
    const org = makeOrg();
    await db.collection("organizations").insertOne(org);
    await db.collection("billingAccounts").insertOne({
      organizationId: org._id,
      status: "active",
      createdAt: new Date(),
    });

    const result = await listOrganizations(db, { limit: 50, offset: 0 });

    expect(result.organizations[0].billingStatus).toBe("active");
  });

  it("should return null billingStatus when no billing account exists", async () => {
    const org = makeOrg();
    await db.collection("organizations").insertOne(org);

    const result = await listOrganizations(db, { limit: 50, offset: 0 });

    expect(result.organizations[0].billingStatus).toBeNull();
  });

  it("should respect limit and offset for pagination", async () => {
    const orgs = Array.from({ length: 5 }, (_, i) =>
      makeOrg({
        name: `Org ${i}`,
        slug: `org-${i}`,
        createdAt: new Date(Date.now() - i * 1000),
      }),
    );
    await db.collection("organizations").insertMany(orgs);

    const page1 = await listOrganizations(db, { limit: 2, offset: 0 });
    const page2 = await listOrganizations(db, { limit: 2, offset: 2 });
    const page3 = await listOrganizations(db, { limit: 2, offset: 4 });

    expect(page1.organizations).toHaveLength(2);
    expect(page1.total).toBe(5);
    expect(page2.organizations).toHaveLength(2);
    expect(page3.organizations).toHaveLength(1);
  });

  it("should sort organizations newest-first", async () => {
    const org1 = makeOrg({ name: "Old", slug: "old", createdAt: new Date("2024-01-01") });
    const org2 = makeOrg({ name: "New", slug: "new", createdAt: new Date("2025-06-01") });
    await db.collection("organizations").insertMany([org1, org2]);

    const result = await listOrganizations(db, { limit: 50, offset: 0 });

    expect(result.organizations[0].name).toBe("New");
    expect(result.organizations[1].name).toBe("Old");
  });

  it("should filter organizations by search term", async () => {
    await db.collection("organizations").insertMany([
      makeOrg({ name: "Acme Corp", slug: "acme-corp" }),
      makeOrg({ name: "Beta Inc", slug: "beta-inc" }),
    ]);

    const result = await listOrganizations(db, {
      limit: 50,
      offset: 0,
      search: "acme",
    });

    expect(result.organizations).toHaveLength(1);
    expect(result.organizations[0].name).toBe("Acme Corp");
    expect(result.total).toBe(1);
  });
});

// ── listUsers ────────────────────────────────────────────────────────

function makeUser(overrides?: Record<string, unknown>) {
  return {
    _id: new ObjectId(),
    email: "user@test.com",
    name: "Test User",
    emailVerified: false,
    image: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("listUsers()", () => {
  it("should return an empty list when no users exist", async () => {
    const result = await listUsers(db, { limit: 50, offset: 0 });

    expect(result.users).toHaveLength(0);
    expect(result.total).toBe(0);
  });

  it("should return users with expected summary fields", async () => {
    const user = makeUser({ email: "alice@test.com", name: "Alice" });
    await db.collection(AUTH_COLLECTIONS.users).insertOne(user);

    const result = await listUsers(db, { limit: 50, offset: 0 });

    expect(result.users).toHaveLength(1);
    expect(result.total).toBe(1);
    expect(result.users[0]._id).toEqual(user._id);
    expect(result.users[0].email).toBe("alice@test.com");
    expect(result.users[0].name).toBe("Alice");
    expect(result.users[0].emailVerified).toBe(false);
    expect(result.users[0].createdAt).toEqual(user.createdAt);
    expect(result.users[0]).not.toHaveProperty("image");
    expect(result.users[0]).not.toHaveProperty("updatedAt");
  });

  it("should respect limit and offset for pagination", async () => {
    const users = Array.from({ length: 5 }, (_, i) =>
      makeUser({
        email: `user${i}@test.com`,
        name: `User ${i}`,
        createdAt: new Date(Date.now() - i * 1000),
      }),
    );
    await db.collection(AUTH_COLLECTIONS.users).insertMany(users);

    const page1 = await listUsers(db, { limit: 2, offset: 0 });
    const page2 = await listUsers(db, { limit: 2, offset: 2 });
    const page3 = await listUsers(db, { limit: 2, offset: 4 });

    expect(page1.users).toHaveLength(2);
    expect(page1.total).toBe(5);
    expect(page2.users).toHaveLength(2);
    expect(page3.users).toHaveLength(1);
  });

  it("should sort users newest-first", async () => {
    await db.collection(AUTH_COLLECTIONS.users).insertMany([
      makeUser({ email: "old@test.com", name: "Old", createdAt: new Date("2024-01-01"), updatedAt: new Date("2024-01-01") }),
      makeUser({ email: "new@test.com", name: "New", createdAt: new Date("2025-06-01"), updatedAt: new Date("2025-06-01") }),
    ]);

    const result = await listUsers(db, { limit: 50, offset: 0 });

    expect(result.users[0].name).toBe("New");
    expect(result.users[0].email).toBe("new@test.com");
    expect(result.users[1].name).toBe("Old");
  });

  it("should filter users by search term (email)", async () => {
    await db.collection(AUTH_COLLECTIONS.users).insertMany([
      makeUser({ email: "alice@acme.com", name: "Alice" }),
      makeUser({ email: "bob@beta.com", name: "Bob" }),
    ]);

    const result = await listUsers(db, {
      limit: 50,
      offset: 0,
      search: "acme",
    });

    expect(result.users).toHaveLength(1);
    expect(result.users[0].email).toBe("alice@acme.com");
    expect(result.total).toBe(1);
  });

  it("should filter users by search term (name)", async () => {
    await db.collection(AUTH_COLLECTIONS.users).insertMany([
      makeUser({ email: "a@test.com", name: "Alice Smith" }),
      makeUser({ email: "b@test.com", name: "Bob Jones" }),
    ]);

    const result = await listUsers(db, {
      limit: 50,
      offset: 0,
      search: "Alice",
    });

    expect(result.users).toHaveLength(1);
    expect(result.users[0].name).toBe("Alice Smith");
    expect(result.total).toBe(1);
  });

  it("should ignore empty or whitespace-only search", async () => {
    await db.collection(AUTH_COLLECTIONS.users).insertOne(makeUser());

    const result = await listUsers(db, { limit: 50, offset: 0, search: "   " });

    expect(result.users).toHaveLength(1);
    expect(result.total).toBe(1);
  });
});

// ── getOrganizationDetail ────────────────────────────────────────────

describe("getOrganizationDetail()", () => {
  it("should return null when organization does not exist", async () => {
    const result = await getOrganizationDetail(db, new ObjectId());

    expect(result).toBeNull();
  });

  it("should return organization details with counts", async () => {
    const org = makeOrg();
    await db.collection("organizations").insertOne(org);

    const teamId1 = new ObjectId();
    const teamId2 = new ObjectId();
    await db.collection("teams").insertMany([
      { _id: teamId1, organizationId: org._id, name: "Team A", createdAt: new Date() },
      { _id: teamId2, organizationId: org._id, name: "Team B", createdAt: new Date() },
    ]);

    await db.collection("memberships").insertMany([
      makeMembership(org._id),
      makeMembership(org._id),
      makeMembership(org._id),
    ]);

    const result = await getOrganizationDetail(db, org._id);

    expect(result).not.toBeNull();
    expect(result!.name).toBe("Test Org");
    expect(result!.memberCount).toBe(3);
    expect(result!.teamCount).toBe(2);
    expect(result!.plan).toBe("team");
  });

  it("should include billing data when present", async () => {
    const org = makeOrg();
    await db.collection("organizations").insertOne(org);
    await db.collection("billingAccounts").insertOne({
      organizationId: org._id,
      status: "active",
      plan: "team",
      createdAt: new Date(),
    });

    const result = await getOrganizationDetail(db, org._id);

    expect(result!.billing).not.toBeNull();
    expect(result!.billing!.status).toBe("active");
  });

  it("should return null billing when no billing account exists", async () => {
    const org = makeOrg();
    await db.collection("organizations").insertOne(org);

    const result = await getOrganizationDetail(db, org._id);

    expect(result!.billing).toBeNull();
  });

  it("should accept a string orgId", async () => {
    const org = makeOrg();
    await db.collection("organizations").insertOne(org);

    const result = await getOrganizationDetail(db, org._id.toString());

    expect(result).not.toBeNull();
    expect(result!.name).toBe("Test Org");
  });
});

// ── getPlatformHealth ────────────────────────────────────────────────

describe("getPlatformHealth()", () => {
  it("should return zero counts on an empty database", async () => {
    const health = await getPlatformHealth(db);

    expect(health.totalOrganizations).toBe(0);
    expect(health.totalUsers).toBe(0);
    expect(health.activeSessions).toBe(0);
    expect(health.recentErrors).toBe(0);
    expect(health.timestamp).toBeInstanceOf(Date);
  });

  it("should count organizations", async () => {
    await db.collection("organizations").insertMany([
      makeOrg({ slug: "org-a" }),
      makeOrg({ slug: "org-b" }),
    ]);

    const health = await getPlatformHealth(db);

    expect(health.totalOrganizations).toBe(2);
  });

  it("should count users from the Better Auth 'users' collection", async () => {
    await db.collection(AUTH_COLLECTIONS.users).insertMany([
      { _id: new ObjectId(), email: "a@test.com", name: "A", createdAt: new Date(), updatedAt: new Date() },
      { _id: new ObjectId(), email: "b@test.com", name: "B", createdAt: new Date(), updatedAt: new Date() },
    ]);

    const health = await getPlatformHealth(db);

    expect(health.totalUsers).toBe(2);
  });

  it("should count active sessions (not expired)", async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const past = new Date(Date.now() - 60 * 60 * 1000);

    await db.collection(AUTH_COLLECTIONS.sessions).insertMany([
      { _id: new ObjectId(), userId: "u1", token: "t1", expiresAt: future, createdAt: new Date(), updatedAt: new Date() },
      { _id: new ObjectId(), userId: "u2", token: "t2", expiresAt: future, createdAt: new Date(), updatedAt: new Date() },
      { _id: new ObjectId(), userId: "u3", token: "t3", expiresAt: past, createdAt: new Date(), updatedAt: new Date() },
    ]);

    const health = await getPlatformHealth(db);

    expect(health.activeSessions).toBe(2);
  });

  it("should count recent error audit entries from last 24 hours", async () => {
    const now = new Date();
    const recent = new Date(now.getTime() - 12 * 60 * 60 * 1000);
    const old = new Date(now.getTime() - 48 * 60 * 60 * 1000);

    await db.collection("auditLogs").insertMany([
      {
        organizationId: null,
        action: "auth.login_failed",
        timestamp: recent,
        actor: { userId: null, type: "system" },
      },
      {
        organizationId: null,
        action: "auth.login_failed",
        timestamp: recent,
        actor: { userId: null, type: "system" },
      },
      {
        organizationId: null,
        action: "auth.login_failed",
        timestamp: old,
        actor: { userId: null, type: "system" },
      },
      {
        organizationId: null,
        action: "auth.login",
        timestamp: recent,
        actor: { userId: null, type: "user" },
      },
    ]);

    const health = await getPlatformHealth(db);

    expect(health.recentErrors).toBe(2);
  });
});

// ── runAllMigrations / runAllSeeds ───────────────────────────────────

describe("runAllMigrations()", () => {
  it("should apply pending migrations and return count", async () => {
    const result = await runAllMigrations(db);

    expect(result.migrationsApplied).toBeGreaterThanOrEqual(0);
    expect(typeof result.migrationsApplied).toBe("number");
  }, 15_000);

  it("should be idempotent — running twice applies zero the second time", async () => {
    await runAllMigrations(db);
    const result = await runAllMigrations(db);

    expect(result.migrationsApplied).toBe(0);
  }, 15_000);
});

describe("runAllSeeds()", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.SUPERADMIN_EMAIL = "admin@test.com";
    process.env.SUPERADMIN_PASSWORD = "TestPassword123!";
    process.env.SUPERADMIN_NAME = "Test Admin";
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it("should apply pending seeds and return count", async () => {
    await runAllMigrations(db);

    const result = await runAllSeeds(db);

    expect(result.seedsApplied).toBeGreaterThanOrEqual(0);
    expect(typeof result.seedsApplied).toBe("number");
  }, 15_000);

  it("should be idempotent — running twice applies zero the second time", async () => {
    await runAllMigrations(db);
    await runAllSeeds(db);
    const result = await runAllSeeds(db);

    expect(result.seedsApplied).toBe(0);
  }, 15_000);
});
