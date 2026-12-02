import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import {
  auditEntriesToCsv,
  parseAuditQuery,
  redactAuditPayload,
} from "../../../lib/modules/audit/audit-query.js";
import { purgeExpiredAuditLogs } from "../../../lib/modules/audit/audit-retention.js";
import { AuditLogRepository } from "../../../lib/modules/audit/audit.repository.js";
import {
  ENTERPRISE_AUDIT_RETENTION_FLOOR_WEEKS,
  resolveAuditLogRetentionWeeks,
} from "../../../lib/modules/organization/organization.schema.js";
import type { AuditLogEntry } from "../../../lib/modules/audit/audit.schema.js";

const WEEK = 7 * 86_400_000;

describe("audit redaction and CSV", () => {
  it("masks secrets and dataset content but keeps ids and structure", () => {
    const id = new ObjectId();
    expect(
      redactAuditPayload({
        name: "Receipts",
        apiKey: "sk-live",
        provider: { webhook_secret: "x", label: "Acme" },
        samples: [{ input: "card 4111" }],
        recommendation: { reason: "cheap", expected: { value: 1 } },
        presetId: id,
      }),
    ).toEqual({
      name: "Receipts",
      apiKey: "[redacted]",
      provider: { webhook_secret: "[redacted]", label: "Acme" },
      samples: "[redacted]",
      recommendation: { reason: "cheap", expected: "[redacted]" },
      presetId: id,
    });
  });

  it("writes CSV that spreadsheets can't run as formulas", () => {
    const csv = auditEntriesToCsv([
      {
        _id: new ObjectId(),
        organizationId: null,
        actor: { userId: null, type: "system" },
        action: "dataset.update",
        resourceType: "=HYPERLINK(\"http://x\")",
        resourceId: "r1",
        before: null,
        after: { note: 'say "hi"' },
        metadata: { ip: "1.2.3.4", userAgent: "", correlationId: "" },
        timestamp: new Date("2026-12-01T00:00:00Z"),
      } as AuditLogEntry,
    ]);
    const [header, row] = csv.trim().split("\n");
    expect(header).toBe("timestamp,action,actorType,actorId,resourceType,resourceId,ip,before,after");
    expect(row).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(row).toContain(`"{""note"":""say \\""hi\\""""}"`);
  });
});

describe("audit queries and retention", () => {
  beforeAll(setupTestDb, 60_000);
  afterAll(teardownTestDb);
  beforeEach(clearTestDb);

  it("filters by workspace: the workspace, its benchmarks, and payloads that name it", async () => {
    const db = getTestDb();
    const orgId = new ObjectId();
    const workspace = new ObjectId();
    const benchmark = new ObjectId();
    await db.collection("benchmarks").insertOne({ _id: benchmark, organizationId: orgId, presetId: workspace });
    const entry = (resourceId: unknown, after: Record<string, unknown> | null = null) => ({
      organizationId: orgId,
      actor: { userId: null, type: "system" },
      action: "dataset.update",
      resourceType: "x",
      resourceId,
      before: null,
      after,
      metadata: { ip: "", userAgent: "", correlationId: "" },
      timestamp: new Date(),
    });
    await db.collection("auditLogs").insertMany([
      entry(workspace),
      entry(benchmark),
      entry(new ObjectId(), { presetId: workspace.toString() }),
      entry(new ObjectId()),
    ]);
    const options = await parseAuditQuery(db, orgId, new URLSearchParams({ workspaceId: workspace.toString() }), { limit: 50, offset: 0 });
    if ("error" in options) throw new Error(options.error);
    expect(await new AuditLogRepository(db).findByOrg(orgId, options)).toHaveLength(3);
    expect(await parseAuditQuery(db, orgId, new URLSearchParams({ workspaceId: "nope" }), { limit: 1, offset: 0 })).toEqual({
      error: "Invalid workspace filter",
    });
  });

  it("keeps Enterprise logs at least a year, whatever the override says", () => {
    expect(resolveAuditLogRetentionWeeks({ plan: "enterprise" })).toBe(ENTERPRISE_AUDIT_RETENTION_FLOOR_WEEKS);
    expect(resolveAuditLogRetentionWeeks({ plan: "enterprise", settings: { operational: { auditLogRetentionWeeks: 4 } } })).toBe(52);
    expect(resolveAuditLogRetentionWeeks({ plan: "enterprise", settings: { operational: { auditLogRetentionWeeks: 104 } } })).toBe(104);
    expect(resolveAuditLogRetentionWeeks({ plan: "free" })).toBe(1);
  });

  it("purges old entries per org, honours the floor and legal hold, and leaves a tombstone", async () => {
    const db = getTestDb();
    const now = new Date("2026-12-01T00:00:00Z");
    const free = new ObjectId();
    const enterprise = new ObjectId();
    const held = new ObjectId();
    await db.collection("organizations").insertMany([
      { _id: free, plan: "free" },
      { _id: enterprise, plan: "enterprise" },
      { _id: held, plan: "free", settings: { operational: { auditLegalHold: { since: now, setBy: "x", reason: "Matter 42" } } } },
    ]);
    const at = (orgId: ObjectId, weeksAgo: number) => ({
      organizationId: orgId,
      actor: { userId: null, type: "system" },
      action: "dataset.update",
      resourceType: "x",
      resourceId: null,
      before: null,
      after: null,
      metadata: { ip: "", userAgent: "", correlationId: "" },
      timestamp: new Date(now.getTime() - weeksAgo * WEEK),
    });
    await db.collection("auditLogs").insertMany([
      at(free, 3), at(free, 2), at(free, 0),
      at(enterprise, 40), at(enterprise, 60),
      at(held, 10),
    ]);

    expect(await purgeExpiredAuditLogs(db, now)).toEqual({ purged: 3, orgs: 2, held: 1 });
    const left = async (orgId: ObjectId) =>
      db.collection("auditLogs").countDocuments({ organizationId: orgId, action: { $ne: "audit.purge" } });
    expect(await left(free)).toBe(1);
    expect(await left(enterprise)).toBe(1);
    expect(await left(held)).toBe(1);
    const tombstone = await db.collection("auditLogs").findOne({ organizationId: free, action: "audit.purge" });
    expect(tombstone?.after).toMatchObject({ deleted: 2, retentionWeeks: 1 });

    // Ten weeks on: the free org's last entry expires; the Enterprise entry (now 50 weeks old) is
    // still inside the 52-week floor. Earlier tombstones survive.
    expect(await purgeExpiredAuditLogs(db, new Date(now.getTime() + 10 * WEEK))).toMatchObject({ purged: 1, orgs: 1 });
    expect(await db.collection("auditLogs").countDocuments({ organizationId: free, action: "audit.purge" })).toBe(2);
  });
});
