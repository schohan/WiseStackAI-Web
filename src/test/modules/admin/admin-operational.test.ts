import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import {
  DEFAULT_AUDIT_LOG_RETENTION_WEEKS,
  resolveAuditLogRetentionWeeks,
} from "../../../lib/modules/organization/organization.schema.js";
import {
  buildOrganizationOperationalView,
  updateOrganizationOperational,
} from "../../../lib/modules/admin/admin-operational.service.js";
import { getOrganizationDetail } from "../../../lib/modules/admin/admin.service.js";
import type { OrganizationDocument } from "../../../lib/modules/organization/organization.schema.js";
import { SYSTEM_CONFIG_COLLECTION } from "../../../lib/modules/system-config/system-config.schema.js";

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

function makeOrg(overrides?: Partial<OrganizationDocument> & Record<string, unknown>) {
  const now = new Date();
  return {
    _id: new ObjectId(),
    name: "Ops Org",
    slug: "ops-org",
    ownerId: null,
    plan: "starter",
    settings: {
      defaultProjectConfig: {},
      complianceRequirements: [],
      budgetThresholds: {},
    },
    featureFlags: {},
    status: "active" as const,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } satisfies OrganizationDocument;
}

describe("resolveAuditLogRetentionWeeks", () => {
  it("uses plan defaults when no override", () => {
    expect(resolveAuditLogRetentionWeeks({ plan: "free" })).toBe(1);
    expect(resolveAuditLogRetentionWeeks({ plan: "starter" })).toBe(2);
    expect(resolveAuditLogRetentionWeeks({ plan: "growth" })).toBe(4);
    expect(resolveAuditLogRetentionWeeks({ plan: "business" })).toBe(12);
    // Enterprise's 26-week default is raised to the 52-week audit floor.
    expect(resolveAuditLogRetentionWeeks({ plan: "enterprise" })).toBe(52);
  });

  it("normalizes legacy team/platform plans", () => {
    expect(resolveAuditLogRetentionWeeks({ plan: "team" })).toBe(
      DEFAULT_AUDIT_LOG_RETENTION_WEEKS.starter,
    );
    expect(resolveAuditLogRetentionWeeks({ plan: "platform" })).toBe(
      DEFAULT_AUDIT_LOG_RETENTION_WEEKS.growth,
    );
  });

  it("honors positive integer overrides", () => {
    expect(
      resolveAuditLogRetentionWeeks({
        plan: "free",
        settings: { operational: { auditLogRetentionWeeks: 40 } },
      }),
    ).toBe(40);
  });

  it("ignores null/invalid overrides", () => {
    expect(
      resolveAuditLogRetentionWeeks({
        plan: "starter",
        settings: { operational: { auditLogRetentionWeeks: null } },
      }),
    ).toBe(2);
    expect(
      resolveAuditLogRetentionWeeks({
        plan: "starter",
        settings: { operational: { auditLogRetentionWeeks: 0 } },
      }),
    ).toBe(2);
  });
});

describe("organization operational settings", () => {
  it("builds detail with plan default retention and platform defaults", async () => {
    const org = makeOrg({ plan: "growth" });
    await db.collection("organizations").insertOne(org);

    const view = await buildOrganizationOperationalView(db, org);

    expect(view.auditLogRetention).toEqual({
      planDefault: 4,
      override: null,
      effective: 4,
    });
    expect(view.apiRateLimitPerMinute.effective).toBe(60);
    expect(view.maintenanceWindowCron.effective).toBe("");
    const matcher = view.featureFlags.find((f) => f.key === "enableDriftMonitoring");
    expect(matcher?.kind).toBe("release");
    expect(matcher?.platformMode).toBeNull();
    expect(matcher?.platformEnabled).toBe(false);
    expect(matcher?.effective).toBe(false);
    expect(view.featureFlags.some((f) => f.key === "enableApiAccess" && f.effective)).toBe(
      true,
    );
  });

  it("overrides and clears audit retention", async () => {
    const org = makeOrg({ plan: "free" });
    await db.collection("organizations").insertOne(org);
    const actorId = new ObjectId();
    const headers = new Headers();

    const afterOverride = await updateOrganizationOperational(
      db,
      org._id,
      { auditLogRetentionWeeks: 8 },
      { headers, actorId },
    );
    expect(afterOverride.auditLogRetention.override).toBe(8);
    expect(afterOverride.auditLogRetention.effective).toBe(8);

    const afterClear = await updateOrganizationOperational(
      db,
      org._id,
      { auditLogRetentionWeeks: null },
      { headers, actorId },
    );
    expect(afterClear.auditLogRetention.override).toBeNull();
    expect(afterClear.auditLogRetention.effective).toBe(1);
  });

  it("overrides and clears feature flags and rate limit", async () => {
    const org = makeOrg({ plan: "free" });
    await db.collection("organizations").insertOne(org);
    const actorId = new ObjectId();
    const headers = new Headers();

    const after = await updateOrganizationOperational(
      db,
      org._id,
      {
        featureFlags: { enableDriftMonitoring: true },
        apiRateLimitPerMinute: 120,
        maintenanceWindowCron: "0 3 * * 1",
      },
      { headers, actorId },
    );

    const matcher = after.featureFlags.find((f) => f.key === "enableDriftMonitoring");
    expect(matcher?.planDefault).toBe(false);
    expect(matcher?.override).toBe(true);
    expect(matcher?.effective).toBe(true);
    expect(after.apiRateLimitPerMinute.override).toBe(120);
    expect(after.apiRateLimitPerMinute.effective).toBe(120);
    expect(after.maintenanceWindowCron.override).toBe("0 3 * * 1");

    const cleared = await updateOrganizationOperational(
      db,
      org._id,
      {
        featureFlags: { enableDriftMonitoring: null },
        apiRateLimitPerMinute: null,
        maintenanceWindowCron: null,
      },
      { headers, actorId },
    );
    const quickCompareCleared = cleared.featureFlags.find(
      (f) => f.key === "enableDriftMonitoring",
    );
    expect(quickCompareCleared?.override).toBeNull();
    expect(quickCompareCleared?.effective).toBe(false);
    expect(cleared.apiRateLimitPerMinute.override).toBeNull();
    expect(cleared.maintenanceWindowCron.override).toBeNull();

    const remaining = await db.collection(SYSTEM_CONFIG_COLLECTION).countDocuments({
      scope: "org",
      scopeId: org._id.toString(),
    });
    expect(remaining).toBe(0);
  });

  it("includes operational payload on getOrganizationDetail", async () => {
    const org = makeOrg({
      plan: "enterprise",
      settings: {
        defaultProjectConfig: {},
        complianceRequirements: [],
        budgetThresholds: {},
        operational: { auditLogRetentionWeeks: 10 },
      },
    });
    await db.collection("organizations").insertOne(org);

    const detail = await getOrganizationDetail(db, org._id);
    expect(detail).not.toBeNull();
    // An override below the Enterprise floor is stored but can't shorten retention below 52 weeks.
    expect(detail!.operational.auditLogRetention.override).toBe(10);
    expect(detail!.operational.auditLogRetention.effective).toBe(52);
    expect(detail!.operational.auditLogRetention.planDefault).toBe(26);
    expect(detail!.operational.auditLegalHold).toBeNull();
  });
});
