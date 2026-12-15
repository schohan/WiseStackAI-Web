import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";

let db: Db;
const orgId = new ObjectId();
const userId = new ObjectId();

vi.mock("../../../lib/db-config", () => ({ getMongoDb: () => db }));
vi.mock("../../../lib/middleware", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../lib/middleware")>();
  return {
    ...actual,
    requireAuth: async () => ({ user: { id: userId.toString() }, session: {} }),
    resolveTenantContext: async () => orgId,
    requirePermission: async () => ({ ok: true }),
  };
});

beforeAll(async () => {
  db = await setupTestDb();
});
afterAll(async () => {
  await teardownTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: orgId,
    name: "Org",
    slug: "org",
    ownerId: userId,
    plan: "free",
    settings: {},
    featureFlags: { enableApiAccess: false },
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
});

describe("PUT /api/orgs/:orgId", () => {
  it("refuses feature flags, so an org admin can't switch on a platform feature", async () => {
    const { PUT } = await import("../../../pages/api/orgs/[orgId]/index.js");
    const res = await PUT({
      params: { orgId: orgId.toString() },
      request: new Request("http://localhost", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ featureFlags: { enableApiAccess: true } }),
      }),
    } as unknown as import("astro").APIContext);

    expect(res.status).toBe(400);
    const org = await db.collection(ORGANIZATIONS_COLLECTION).findOne({ _id: orgId });
    expect(org?.featureFlags?.enableApiAccess).toBe(false);
  });
});
