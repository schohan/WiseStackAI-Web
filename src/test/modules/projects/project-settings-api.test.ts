import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext } from "astro";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";

let db: Db;
let viewer: ObjectId;
const orgId = new ObjectId();
const projectId = new ObjectId();

vi.mock("../../../lib/db-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/db-config")>()),
  getMongoDb: () => db,
}));
// Signed in with project.update; only the owner/admin rule is under test.
vi.mock("../../../lib/middleware", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/middleware")>()),
  requireAuth: async () => ({ user: { id: viewer.toString() } }),
  resolveTenantContext: async () => orgId,
  requirePermission: async () => undefined,
  getSuperadminUserIds: async () => [],
}));

const { PUT } = await import("../../../pages/api/orgs/[orgId]/projects/[projectId]");

const put = (body: unknown) =>
  PUT({
    params: { orgId: orgId.toString(), projectId: projectId.toString() },
    request: new Request("http://localhost/api", { method: "PUT", body: JSON.stringify(body) }),
  } as unknown as APIContext);

beforeAll(async () => {
  db = await setupTestDb();
});
afterAll(async () => {
  await teardownTestDb();
});

describe("who may change a project", () => {
  const owner = new ObjectId();
  beforeEach(async () => {
    await clearTestDb();
    await db.collection("projects").insertOne({
      _id: projectId, organizationId: orgId, teamId: null, name: "P", visibility: "team", createdBy: owner, ownerId: owner,
      createdAt: new Date(), updatedAt: new Date(),
    });
  });

  it("refuses visibility, team and status changes from someone who is neither owner nor admin", async () => {
    viewer = new ObjectId();
    for (const body of [{ visibility: "org" }, { teamId: new ObjectId().toString() }, { status: "archived" }]) {
      expect((await put(body)).status).toBe(403);
    }
    expect(await db.collection("projects").findOne({ _id: projectId })).toMatchObject({ visibility: "team", teamId: null });
  });

  it("lets the owner change them", async () => {
    viewer = owner;
    expect((await put({ visibility: "org" })).status).toBe(200);
    expect((await db.collection("projects").findOne({ _id: projectId }))?.visibility).toBe("org");
  });
});
