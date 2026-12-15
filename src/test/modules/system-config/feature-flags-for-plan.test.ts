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
import {
  FEATURE_FLAG_KEYS,
  SYSTEM_CONFIG_COLLECTION,
} from "../../../lib/modules/system-config/system-config.schema.js";
import { seed025FeaturesOnByDefault } from "../../../lib/db/seeds/025-features-on-by-default.js";
import { updateFeatureRelease } from "../../../lib/modules/admin/feature-release.service.js";
import {
  guardBenchmarksApi,
  isBenchmarksEnabled,
} from "../../../lib/features/benchmarks/workflows/runs/benchmark-access.js";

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

  it("turns every feature but drift monitoring on for every plan", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("free");

    const flags = new SystemConfigService(db);
    const resolved = await flags.getFeatureFlagsForOrg(orgId);
    for (const key of FEATURE_FLAG_KEYS) {
      expect(resolved[key], key).toBe(key !== "enableDriftMonitoring");
    }
    expect(await guardBenchmarksApi(db, orgId)).toBeNull();
  });

  it("keeps drift monitoring off until a superadmin opens it", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("enterprise");
    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableDriftMonitoring")).toBe(false);
  });

  it("rewrites seeded tier rows to the new defaults and keeps a superadmin's row", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("starter");
    const system = new ObjectId("000000000000000000000000");
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertMany([
      { key: "enableWebhooks", value: false, valueType: "boolean", scope: "tier", scopeId: "starter", updatedBy: system },
      { key: "enableApiAccess", value: false, valueType: "boolean", scope: "tier", scopeId: "starter", updatedBy: new ObjectId() },
      { key: "enableQuickCompare", value: { mode: "off", tenantIds: [] }, valueType: "json", scope: "global" },
    ]);
    await seed025FeaturesOnByDefault.run(db);

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableWebhooks")).toBe(true);
    expect(await flags.isFeatureEnabled(orgId, "enableApiAccess")).toBe(false);
    expect(await flags.isFeatureEnabled(orgId, "enableQuickCompare")).toBe(true);
  });

  it("ignores a tier row that would turn a release feature on", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("starter");
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableDriftMonitoring",
      value: true,
      valueType: "boolean",
      scope: "tier",
      scopeId: "starter",
    });

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableDriftMonitoring")).toBe(false);
  });

  it("turns a release feature on for every tenant", async () => {
    await clearTestDb();
    const { db, orgId } = await seedOrg("free");
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableQuickCompare",
      value: { mode: "all", tenantIds: [] },
      valueType: "json",
      scope: "global",
    });

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableQuickCompare")).toBe(true);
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
        key: "enableCustomBenchmark",
        mode: "selected",
        tenantIds: [selected.toString()],
      },
      { headers: new Headers(), actorId: new ObjectId() },
    );

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(selected, "enableCustomBenchmark")).toBe(true);
    expect(await flags.isFeatureEnabled(other, "enableCustomBenchmark")).toBe(false);
    expect(await isBenchmarksEnabled(db, selected)).toBe(true);
    expect(await isBenchmarksEnabled(db, other)).toBe(false);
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
        key: "enableQuickCompare",
        value: false,
        valueType: "boolean",
        scope: "org",
        scopeId: selected.toString(),
      },
      {
        key: "enableQuickCompare",
        value: true,
        valueType: "boolean",
        scope: "org",
        scopeId: held.toString(),
      },
    ]);

    await updateFeatureRelease(
      db,
      {
        key: "enableQuickCompare",
        mode: "selected",
        tenantIds: [selected.toString()],
      },
      { headers: new Headers(), actorId: new ObjectId() },
    );

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(selected, "enableQuickCompare")).toBe(true);
    expect(await flags.isFeatureEnabled(held, "enableQuickCompare")).toBe(true);
    const cleared = await db.collection(SYSTEM_CONFIG_COLLECTION).findOne({
      key: "enableQuickCompare",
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
        key: "enableQuickCompare",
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
        key: "enableQuickCompare",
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
    expect(await flags.isFeatureEnabled(forcedOn, "enableQuickCompare")).toBe(true);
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
    expect(await flags.isFeatureEnabled(orgId, "enableDriftMonitoring")).toBe(false);
  });
});
