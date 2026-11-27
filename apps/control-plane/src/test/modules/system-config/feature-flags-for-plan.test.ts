import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
  getTestDb,
} from "../../helpers/mongodb.js";
import { SystemConfigService } from "../../../lib/modules/system-config/system-config.service.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";
import { SYSTEM_CONFIG_COLLECTION } from "../../../lib/modules/system-config/system-config.schema.js";
import { updateFeatureRelease } from "../../../lib/modules/admin/feature-release.service.js";
import {
  guardEvaluationsApi,
  isEvaluationsEnabled,
} from "../../../lib/features/evaluations/workflows/runs/evaluation-access.js";

describe("feature flags follow release settings and current plan ids", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  async function seedOrg(plan: string) {
    const db = getTestDb();
    const orgId = new ObjectId();
    await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
      _id: orgId,
      name: "Flag Org",
      slug: `flag-${orgId.toString()}`,
      plan,
    });
    return { db, orgId };
  }

  it("keeps a release feature off for a paid plan until a superadmin opens it", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("starter");

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableModelMatcher")).toBe(false);
    expect(await flags.isFeatureEnabled(orgId, "enableCustomEvaluation")).toBe(false);
    expect(await flags.isFeatureEnabled(orgId, "enableDriftMonitoring")).toBe(false);
    const blocked = await guardEvaluationsApi(db, orgId);
    expect(blocked?.status).toBe(403);
  });

  it("ignores a tier row that would turn a release feature on", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("starter");
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableModelMatcher",
      value: true,
      valueType: "boolean",
      scope: "tier",
      scopeId: "starter",
    });

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableModelMatcher")).toBe(false);
  });

  it("turns a release feature on for every tenant", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("free");
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableModelMatcher",
      value: { mode: "all", tenantIds: [] },
      valueType: "json",
      scope: "global",
    });

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableModelMatcher")).toBe(true);
  });

  it("turns a release feature on only for selected tenants", async () => {
    await clearTestDb();
    const db = getTestDb();
    const selected = new ObjectId();
    const other = new ObjectId();
    await db.collection(ORGANIZATIONS_COLLECTION).insertMany([
      { _id: selected, name: "Canary", slug: "canary", plan: "free" },
      { _id: other, name: "Later", slug: "later", plan: "enterprise" },
    ]);
    await updateFeatureRelease(
      db,
      {
        key: "enableCustomEvaluation",
        mode: "selected",
        tenantIds: [selected.toString()],
      },
      { headers: new Headers(), actorId: new ObjectId() },
    );

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(selected, "enableCustomEvaluation")).toBe(true);
    expect(await flags.isFeatureEnabled(other, "enableCustomEvaluation")).toBe(false);
    expect(await isEvaluationsEnabled(db, selected)).toBe(true);
    expect(await isEvaluationsEnabled(db, other)).toBe(false);
  });

  it("clears a stale force-off when a selected list includes that tenant", async () => {
    await clearTestDb();
    const db = getTestDb();
    const selected = new ObjectId();
    const held = new ObjectId();
    await db.collection(ORGANIZATIONS_COLLECTION).insertMany([
      { _id: selected, name: "Allowed", slug: "allowed", plan: "enterprise" },
      { _id: held, name: "Held", slug: "held", plan: "enterprise" },
    ]);
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertMany([
      {
        key: "enableModelMatcher",
        value: false,
        valueType: "boolean",
        scope: "org",
        scopeId: selected.toString(),
      },
      {
        key: "enableModelMatcher",
        value: true,
        valueType: "boolean",
        scope: "org",
        scopeId: held.toString(),
      },
    ]);

    await updateFeatureRelease(
      db,
      {
        key: "enableModelMatcher",
        mode: "selected",
        tenantIds: [selected.toString()],
      },
      { headers: new Headers(), actorId: new ObjectId() },
    );

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(selected, "enableModelMatcher")).toBe(true);
    expect(await flags.isFeatureEnabled(held, "enableModelMatcher")).toBe(true);
    const cleared = await db.collection(SYSTEM_CONFIG_COLLECTION).findOne({
      key: "enableModelMatcher",
      scope: "org",
      scopeId: selected.toString(),
    });
    expect(cleared).toBeNull();
  });

  it("lets an org force on or off beat the global release", async () => {
    await clearTestDb();
    const db = getTestDb();
    const forcedOn = new ObjectId();
    const forcedOff = new ObjectId();
    await db.collection(ORGANIZATIONS_COLLECTION).insertMany([
      { _id: forcedOn, name: "Early", slug: "early", plan: "free" },
      { _id: forcedOff, name: "Hold", slug: "hold", plan: "enterprise" },
    ]);
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertMany([
      {
        key: "enableModelMatcher",
        value: { mode: "off", tenantIds: [] },
        valueType: "json",
        scope: "global",
      },
      {
        key: "enableDriftMonitoring",
        value: { mode: "all", tenantIds: [] },
        valueType: "json",
        scope: "global",
      },
      {
        key: "enableModelMatcher",
        value: true,
        valueType: "boolean",
        scope: "org",
        scopeId: forcedOn.toString(),
      },
      {
        key: "enableDriftMonitoring",
        value: false,
        valueType: "boolean",
        scope: "org",
        scopeId: forcedOff.toString(),
      },
    ]);

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(forcedOn, "enableModelMatcher")).toBe(true);
    expect(await flags.isFeatureEnabled(forcedOff, "enableDriftMonitoring")).toBe(false);
  });

  it("keeps plan flags on the subscription when no global row exists", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("starter");
    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableApiAccess")).toBe(true);
  });

  it("lets a tier row turn a plan flag off", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("starter");
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableApiAccess",
      value: false,
      valueType: "boolean",
      scope: "tier",
      scopeId: "starter",
    });

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableApiAccess")).toBe(false);
  });

  it("lets a global release hide a plan flag from every tenant", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("starter");
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableApiAccess",
      value: { mode: "off", tenantIds: [] },
      valueType: "json",
      scope: "global",
    });

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableApiAccess")).toBe(false);
  });

  it("treats a legacy team plan as starter for plan flags", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("team");
    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableApiAccess")).toBe(true);
    expect(await flags.isFeatureEnabled(orgId, "enableModelMatcher")).toBe(false);
  });
});
