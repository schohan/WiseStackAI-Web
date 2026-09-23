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

describe("feature flags follow current plan ids", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("enables model trials for starter when no tier row exists", async () => {
    await clearTestDb();
    const db = getTestDb();
    const orgId = new ObjectId();
    await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
      _id: orgId,
      plan: "starter",
    });

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableModelMatcher")).toBe(true);
  });

  it("keeps model trials off for free, including an explicit free tier row", async () => {
    await clearTestDb();
    const db = getTestDb();
    const orgId = new ObjectId();
    await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
      _id: orgId,
      plan: "free",
    });
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableModelMatcher",
      value: false,
      valueType: "boolean",
      scope: "tier",
      scopeId: "free",
    });

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableModelMatcher")).toBe(false);
  });

  it("lets a starter tier row turn model trials off", async () => {
    await clearTestDb();
    const db = getTestDb();
    const orgId = new ObjectId();
    await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
      _id: orgId,
      plan: "starter",
    });
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableModelMatcher",
      value: false,
      valueType: "boolean",
      scope: "tier",
      scopeId: "starter",
    });

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableModelMatcher")).toBe(false);
  });

  it("treats a legacy team plan as starter", async () => {
    await clearTestDb();
    const db = getTestDb();
    const orgId = new ObjectId();
    await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
      _id: orgId,
      plan: "team",
    });

    const flags = new SystemConfigService(db);
    expect(await flags.isFeatureEnabled(orgId, "enableModelMatcher")).toBe(true);
  });
});
