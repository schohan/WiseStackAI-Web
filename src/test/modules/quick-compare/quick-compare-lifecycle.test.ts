import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import { QuickCompareService } from "../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.service.js";
import {
  QUICK_COMPARES_COLLECTION,
  QuickCompareNotFoundError,
} from "../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";
import { SYSTEM_CONFIG_COLLECTION } from "../../../lib/modules/system-config/system-config.schema.js";

let db: Db;
let orgId: ObjectId;
let projectId: ObjectId;
const ctx = { headers: new Headers(), actorId: new ObjectId() };

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
  projectId = new ObjectId();
  await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
    key: "enableQuickCompare",
    value: { mode: "all", tenantIds: [] },
    valueType: "json",
    scope: "global",
  });
  await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: orgId,
    name: "Quick Compare Org",
    slug: "matcher-org",
    ownerId: ctx.actorId,
    plan: "enterprise",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
});

function match(prompt: string) {
  const now = new Date();
  return {
    _id: new ObjectId(),
    organizationId: orgId,
    teamId: null,
    projectId,
    createdBy: ctx.actorId,
    categoryId: "chat",
    prompt,
    models: [],
    outputs: [],
    status: "completed" as const,
    progress: { completed: 1, total: 1 },
    creditsEstimated: 1,
    creditsCharged: 1,
    createdAt: now,
    updatedAt: now,
  };
}

describe("Quick Compare archive and delete", () => {
  it("hides an archived match from the active list and restores it", async () => {
    const kept = match("keep me");
    const hidden = match("archive me");
    await db.collection(QUICK_COMPARES_COLLECTION).insertMany([kept, hidden]);
    const service = new QuickCompareService(db, orgId);

    await service.setArchived(hidden._id, true, ctx);
    const active = await service.listByProject(projectId);
    expect(active.map((row) => row._id.toString())).toEqual([kept._id.toString()]);

    const archived = await service.listByProject(projectId, { archived: true });
    expect(archived.map((row) => row._id.toString())).toEqual([hidden._id.toString()]);
    expect(archived[0]?.archivedAt).toBeInstanceOf(Date);

    await service.setArchived(hidden._id, false, ctx);
    const restored = await service.listByProject(projectId);
    expect(restored.map((row) => row.prompt).sort()).toEqual(["archive me", "keep me"]);
  });

  it("deletes a completed match", async () => {
    const doc = match("gone");
    await db.collection(QUICK_COMPARES_COLLECTION).insertOne(doc);
    const service = new QuickCompareService(db, orgId);

    await service.deleteQuickCompare(doc._id, ctx);
    expect(await db.collection(QUICK_COMPARES_COLLECTION).countDocuments({ _id: doc._id })).toBe(0);
    await expect(service.deleteQuickCompare(doc._id, ctx)).rejects.toBeInstanceOf(
      QuickCompareNotFoundError,
    );
  });
});
