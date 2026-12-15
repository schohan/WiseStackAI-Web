import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import { AuditLogRepository } from "../../../lib/modules/audit/audit.repository.js";
import { createAuditEntry } from "../../../lib/modules/audit/audit.helper.js";
import { lookupUserEmailsById } from "../../../lib/modules/audit/audit-actor.js";
import {
  AUDIT_ACTIONS,
  AUDIT_LOGS_COLLECTION,
  type CreateAuditLogInput,
} from "../../../lib/modules/audit/audit.schema.js";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema.js";

let db: Db;
let repo: AuditLogRepository;

const TEST_ORG_ID = new ObjectId();
const TEST_USER_ID = new ObjectId();
const TEST_RESOURCE_ID = new ObjectId();

function makeEntry(overrides?: Partial<CreateAuditLogInput>): CreateAuditLogInput {
  return {
    organizationId: TEST_ORG_ID,
    actor: { userId: TEST_USER_ID, type: "user" },
    action: "team.create",
    resourceType: "team",
    resourceId: TEST_RESOURCE_ID,
    before: null,
    after: { name: "Engineering" },
    metadata: {
      ip: "192.168.1.1",
      userAgent: "vitest",
      correlationId: "test-correlation-id",
    },
    ...overrides,
  };
}

beforeAll(async () => {
  db = await setupTestDb();
  repo = new AuditLogRepository(db);
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

// ── Verification 1: log() inserts a document into auditLogs ─────────

describe("AuditLogRepository.log()", () => {
  it("should insert a document into the auditLogs collection", async () => {
    const entry = makeEntry();
    await repo.log(entry);

    const doc = await db.collection(AUDIT_LOGS_COLLECTION).findOne({
      organizationId: TEST_ORG_ID,
    });

    expect(doc).not.toBeNull();
    expect(doc!.action).toBe("team.create");
    expect(doc!.resourceType).toBe("team");
  });

  it("should return the inserted document with _id and timestamp", async () => {
    const entry = makeEntry();
    const result = await repo.log(entry);

    expect(result._id).toBeInstanceOf(ObjectId);
    expect(result.timestamp).toBeInstanceOf(Date);
    expect(result.action).toBe("team.create");
  });

  it("should set timestamp server-side (not from input)", async () => {
    const before = new Date();
    const entry = makeEntry();
    const result = await repo.log(entry);
    const after = new Date();

    expect(result.timestamp.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(result.timestamp.getTime()).toBeLessThanOrEqual(after.getTime());
  });

  it("should persist all fields correctly", async () => {
    const entry = makeEntry({
      before: { name: "Old Team" },
      after: { name: "New Team" },
    });
    const result = await repo.log(entry);

    const doc = await db.collection(AUDIT_LOGS_COLLECTION).findOne({ _id: result._id });

    expect(doc!.organizationId).toEqual(TEST_ORG_ID);
    expect(doc!.actor.userId).toEqual(TEST_USER_ID);
    expect(doc!.actor.type).toBe("user");
    expect(doc!.action).toBe("team.create");
    expect(doc!.resourceType).toBe("team");
    expect(doc!.resourceId).toEqual(TEST_RESOURCE_ID);
    expect(doc!.before).toEqual({ name: "Old Team" });
    expect(doc!.after).toEqual({ name: "New Team" });
    expect(doc!.metadata.ip).toBe("192.168.1.1");
    expect(doc!.metadata.userAgent).toBe("vitest");
    expect(doc!.metadata.correlationId).toBe("test-correlation-id");
  });

  it("should support system-level entries with null organizationId", async () => {
    const entry = makeEntry({
      organizationId: null,
      actor: { userId: null, type: "system" },
      action: "system.config_update",
      resourceType: "systemConfig",
      resourceId: null,
    });
    const result = await repo.log(entry);

    expect(result.organizationId).toBeNull();
    expect(result.actor.type).toBe("system");
  });
});

// ── Verification 2: query by org, date range, action ────────────────

describe("AuditLogRepository.findByOrg()", () => {
  it("should return entries scoped to the given organizationId", async () => {
    const otherOrgId = new ObjectId();
    await repo.log(makeEntry());
    await repo.log(makeEntry({ organizationId: otherOrgId, action: "org.create" }));

    const results = await repo.findByOrg(TEST_ORG_ID, { limit: 50, offset: 0 });

    expect(results).toHaveLength(1);
    expect(results[0].organizationId).toEqual(TEST_ORG_ID);
  });

  it("should filter by date range (from/to)", async () => {
    const t1 = new Date("2025-01-01T00:00:00Z");
    const t2 = new Date("2025-06-01T00:00:00Z");
    const t3 = new Date("2025-12-01T00:00:00Z");

    await db.collection(AUDIT_LOGS_COLLECTION).insertMany([
      { ...makeEntry(), timestamp: t1 },
      { ...makeEntry({ action: "team.update" }), timestamp: t2 },
      { ...makeEntry({ action: "team.delete" }), timestamp: t3 },
    ]);

    const results = await repo.findByOrg(TEST_ORG_ID, {
      from: new Date("2025-03-01T00:00:00Z"),
      to: new Date("2025-09-01T00:00:00Z"),
      limit: 50,
      offset: 0,
    });

    expect(results).toHaveLength(1);
    expect(results[0].action).toBe("team.update");
  });

  it("should filter by action", async () => {
    await repo.log(makeEntry({ action: "team.create" }));
    await repo.log(makeEntry({ action: "team.update" }));
    await repo.log(makeEntry({ action: "team.delete" }));

    const results = await repo.findByOrg(TEST_ORG_ID, {
      action: "team.update",
      limit: 50,
      offset: 0,
    });

    expect(results).toHaveLength(1);
    expect(results[0].action).toBe("team.update");
  });

  it("should filter by actorId", async () => {
    const otherUserId = new ObjectId();
    await repo.log(makeEntry());
    await repo.log(makeEntry({ actor: { userId: otherUserId, type: "user" } }));

    const results = await repo.findByOrg(TEST_ORG_ID, {
      actorId: otherUserId,
      limit: 50,
      offset: 0,
    });

    expect(results).toHaveLength(1);
    expect(results[0].actor.userId).toEqual(otherUserId);
  });

  it("should respect limit and offset for pagination", async () => {
    for (let i = 0; i < 5; i++) {
      await repo.log(makeEntry({ action: "team.create" }));
    }

    const page1 = await repo.findByOrg(TEST_ORG_ID, { limit: 2, offset: 0 });
    const page2 = await repo.findByOrg(TEST_ORG_ID, { limit: 2, offset: 2 });
    const page3 = await repo.findByOrg(TEST_ORG_ID, { limit: 2, offset: 4 });

    expect(page1).toHaveLength(2);
    expect(page2).toHaveLength(2);
    expect(page3).toHaveLength(1);
  });

  it("should return results sorted newest-first", async () => {
    await repo.log(makeEntry({ action: "team.create" }));
    await repo.log(makeEntry({ action: "team.update" }));
    await repo.log(makeEntry({ action: "team.delete" }));

    const results = await repo.findByOrg(TEST_ORG_ID, { limit: 50, offset: 0 });

    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].timestamp.getTime()).toBeGreaterThanOrEqual(
        results[i].timestamp.getTime(),
      );
    }
  });

  it("should combine multiple filters (action + date range + actorId)", async () => {
    const targetUser = new ObjectId();
    const t1 = new Date("2025-06-01T00:00:00Z");
    const t2 = new Date("2025-06-15T00:00:00Z");

    await db.collection(AUDIT_LOGS_COLLECTION).insertMany([
      {
        ...makeEntry({ action: "team.create", actor: { userId: targetUser, type: "user" } }),
        timestamp: t1,
      },
      {
        ...makeEntry({ action: "team.update", actor: { userId: targetUser, type: "user" } }),
        timestamp: t2,
      },
      {
        ...makeEntry({ action: "team.create", actor: { userId: TEST_USER_ID, type: "user" } }),
        timestamp: t2,
      },
    ]);

    const results = await repo.findByOrg(TEST_ORG_ID, {
      action: "team.create",
      actorId: targetUser,
      from: new Date("2025-05-01T00:00:00Z"),
      to: new Date("2025-07-01T00:00:00Z"),
      limit: 50,
      offset: 0,
    });

    expect(results).toHaveLength(1);
    expect(results[0].action).toBe("team.create");
    expect(results[0].actor.userId).toEqual(targetUser);
  });
});

// ── findByResource ──────────────────────────────────────────────────

describe("AuditLogRepository.findByResource()", () => {
  it("should return all entries for a specific resource within an org", async () => {
    const resourceId = new ObjectId();
    await repo.log(makeEntry({ resourceType: "project", resourceId }));
    await repo.log(makeEntry({ resourceType: "project", resourceId, action: "project.update" }));
    await repo.log(makeEntry({ resourceType: "team", resourceId: new ObjectId() }));

    const results = await repo.findByResource(TEST_ORG_ID, "project", resourceId);

    expect(results).toHaveLength(2);
    expect(results.every((r) => r.resourceType === "project")).toBe(true);
  });

  it("should not return entries from other organizations", async () => {
    const resourceId = new ObjectId();
    const otherOrgId = new ObjectId();
    await repo.log(makeEntry({ resourceType: "project", resourceId }));
    await repo.log(makeEntry({
      organizationId: otherOrgId,
      resourceType: "project",
      resourceId,
    }));

    const results = await repo.findByResource(TEST_ORG_ID, "project", resourceId);

    expect(results).toHaveLength(1);
    expect(results[0].organizationId).toEqual(TEST_ORG_ID);
  });

  it("should return results sorted newest-first", async () => {
    const resourceId = new ObjectId();
    await repo.log(makeEntry({ resourceType: "project", resourceId, action: "project.create" }));
    await repo.log(makeEntry({ resourceType: "project", resourceId, action: "project.update" }));

    const results = await repo.findByResource(TEST_ORG_ID, "project", resourceId);

    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].timestamp.getTime()).toBeGreaterThanOrEqual(
        results[i].timestamp.getTime(),
      );
    }
  });
});

// ── Verification 3: no update/delete methods on repository ──────────

describe("append-only invariant", () => {
  it("should not expose an update method", () => {
    expect((repo as unknown as Record<string, unknown>)["update"]).toBeUndefined();
    expect((repo as unknown as Record<string, unknown>)["updateOne"]).toBeUndefined();
    expect((repo as unknown as Record<string, unknown>)["findOneAndUpdate"]).toBeUndefined();
  });

  it("should not expose a delete method", () => {
    expect((repo as unknown as Record<string, unknown>)["delete"]).toBeUndefined();
    expect((repo as unknown as Record<string, unknown>)["deleteOne"]).toBeUndefined();
    expect((repo as unknown as Record<string, unknown>)["deleteMany"]).toBeUndefined();
    expect((repo as unknown as Record<string, unknown>)["remove"]).toBeUndefined();
  });

  it("should only expose log, findByOrg, findByResource, and findForAdmin as public methods", () => {
    const proto = Object.getOwnPropertyNames(AuditLogRepository.prototype);
    const publicMethods = proto.filter((name) => name !== "constructor");

    expect(publicMethods.sort()).toEqual([
      "findByOrg",
      "findByResource",
      "findForAdmin",
      "log",
    ]);
  });
});

// ── Schema constants ────────────────────────────────────────────────

describe("audit schema constants", () => {
  it("should use 'auditLogs' as the collection name", () => {
    expect(AUDIT_LOGS_COLLECTION).toBe("auditLogs");
  });

  it("should have no duplicate actions in AUDIT_ACTIONS", () => {
    const unique = new Set(AUDIT_ACTIONS);
    expect(unique.size).toBe(AUDIT_ACTIONS.length);
  });

  it("should use dot-notation for every action key", () => {
    const dotNotation = /^[a-z]+(?:_[a-z]+)*(?:\.[a-z_]+)+$/;
    const legacyQuickCompareActions = new Set([
      "quickCompare.create",
      "quickCompare.cancel",
      "quickCompare.winner",
      "quickCompare.judgment",
    ]);
    expect(AUDIT_ACTIONS.filter((action) =>
      !dotNotation.test(action) && !legacyQuickCompareActions.has(action),
    )).toEqual([]);
  });
});

// ── createAuditEntry helper ─────────────────────────────────────────

describe("createAuditEntry()", () => {
  function makeHeaders(init?: Record<string, string>): Headers {
    return new Headers(init);
  }

  it("should extract IP from x-forwarded-for header (first entry)", () => {
    const headers = makeHeaders({
      "x-forwarded-for": "10.0.0.1, 10.0.0.2, 10.0.0.3",
      "user-agent": "TestAgent/1.0",
    });

    const result = createAuditEntry({
      organizationId: TEST_ORG_ID,
      actor: { userId: TEST_USER_ID, type: "user" },
      action: "team.create",
      resourceType: "team",
      resourceId: TEST_RESOURCE_ID,
      headers,
    });

    expect(result.metadata.ip).toBe("10.0.0.1");
  });

  it("should fall back to x-real-ip when x-forwarded-for is absent", () => {
    const headers = makeHeaders({
      "x-real-ip": "172.16.0.1",
      "user-agent": "TestAgent/1.0",
    });

    const result = createAuditEntry({
      organizationId: TEST_ORG_ID,
      actor: { userId: TEST_USER_ID, type: "user" },
      action: "team.create",
      resourceType: "team",
      resourceId: TEST_RESOURCE_ID,
      headers,
    });

    expect(result.metadata.ip).toBe("172.16.0.1");
  });

  it("should fall back to 'unknown' when no IP headers are present", () => {
    const headers = makeHeaders({ "user-agent": "TestAgent/1.0" });

    const result = createAuditEntry({
      organizationId: TEST_ORG_ID,
      actor: { userId: TEST_USER_ID, type: "user" },
      action: "team.create",
      resourceType: "team",
      resourceId: TEST_RESOURCE_ID,
      headers,
    });

    expect(result.metadata.ip).toBe("unknown");
  });

  it("should extract user-agent from headers", () => {
    const headers = makeHeaders({ "user-agent": "Mozilla/5.0 Test" });

    const result = createAuditEntry({
      organizationId: TEST_ORG_ID,
      actor: { userId: TEST_USER_ID, type: "user" },
      action: "team.create",
      resourceType: "team",
      resourceId: TEST_RESOURCE_ID,
      headers,
    });

    expect(result.metadata.userAgent).toBe("Mozilla/5.0 Test");
  });

  it("should fall back to 'unknown' when user-agent is absent", () => {
    const headers = makeHeaders();

    const result = createAuditEntry({
      organizationId: TEST_ORG_ID,
      actor: { userId: TEST_USER_ID, type: "user" },
      action: "team.create",
      resourceType: "team",
      resourceId: TEST_RESOURCE_ID,
      headers,
    });

    expect(result.metadata.userAgent).toBe("unknown");
  });

  it("should generate a correlationId when none is provided", () => {
    const headers = makeHeaders();

    const result = createAuditEntry({
      organizationId: TEST_ORG_ID,
      actor: { userId: TEST_USER_ID, type: "user" },
      action: "team.create",
      resourceType: "team",
      resourceId: TEST_RESOURCE_ID,
      headers,
    });

    expect(result.metadata.correlationId).toBeDefined();
    expect(result.metadata.correlationId.length).toBeGreaterThan(0);
  });

  it("should use the provided correlationId when given", () => {
    const headers = makeHeaders();

    const result = createAuditEntry({
      organizationId: TEST_ORG_ID,
      actor: { userId: TEST_USER_ID, type: "user" },
      action: "team.create",
      resourceType: "team",
      resourceId: TEST_RESOURCE_ID,
      headers,
      correlationId: "custom-id-123",
    });

    expect(result.metadata.correlationId).toBe("custom-id-123");
  });

  it("should default before and after to null when not provided", () => {
    const headers = makeHeaders();

    const result = createAuditEntry({
      organizationId: TEST_ORG_ID,
      actor: { userId: TEST_USER_ID, type: "user" },
      action: "team.create",
      resourceType: "team",
      resourceId: TEST_RESOURCE_ID,
      headers,
    });

    expect(result.before).toBeNull();
    expect(result.after).toBeNull();
  });

  it("should pass through before and after when provided", () => {
    const headers = makeHeaders();
    const before = { name: "Old" };
    const after = { name: "New" };

    const result = createAuditEntry({
      organizationId: TEST_ORG_ID,
      actor: { userId: TEST_USER_ID, type: "user" },
      action: "team.update",
      resourceType: "team",
      resourceId: TEST_RESOURCE_ID,
      before,
      after,
      headers,
    });

    expect(result.before).toEqual(before);
    expect(result.after).toEqual(after);
  });
});

describe("lookupUserEmailsById()", () => {
  it("maps user ids to emails", async () => {
    const userId = new ObjectId();
    await db.collection(AUTH_COLLECTIONS.users).insertOne({
      _id: userId,
      email: "admin@example.com",
      name: "Admin",
    });

    const emails = await lookupUserEmailsById(db, [userId, null, "not-an-id"]);
    expect(emails.get(userId.toString())).toBe("admin@example.com");
    expect(emails.size).toBe(1);
  });

  it("includes model.bulk_promote as a distinct action", () => {
    expect(AUDIT_ACTIONS).toContain("model.bulk_promote");
  });
});
