import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../test/helpers/mongodb";
import { seed016RbacSync } from "./016-rbac-sync";
import { PERMISSION_DEFINITIONS, ROLE_DEFINITIONS } from "../../modules/rbac/rbac.schema";

describe("RBAC sync from rbac.schema.ts (run on every db:seed)", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("rbac-sync"));
    vi.spyOn(console, "log").mockImplementation(() => undefined);
  }, 60_000);

  afterAll(async () => {
    vi.restoreAllMocks();
    await client?.close();
    await server?.stop();
  });

  it("adds missing permissions and mappings, keeps extra ones, and is safe to rerun", async () => {
    await db.collection("roles").insertMany(ROLE_DEFINITIONS.map((role) => ({ _id: new ObjectId(), name: role.name })));
    // An older database: one permission already exists, plus a stored mapping the code no longer lists.
    const legacyPermission = await db.collection("permissions").insertOne({ key: "legacy.permission" });
    const viewer = await db.collection("roles").findOne({ name: "viewer" });
    await db.collection("rolePermissions").insertOne({ roleId: viewer!._id, permissionId: legacyPermission.insertedId });

    await seed016RbacSync.run(db);
    await seed016RbacSync.run(db);

    expect(await db.collection("permissions").countDocuments({ key: { $in: PERMISSION_DEFINITIONS.map((p) => p.key) } })).toBe(
      PERMISSION_DEFINITIONS.length,
    );
    const expectedMappings = ROLE_DEFINITIONS.reduce((sum, role) => sum + role.permissions.length, 0);
    expect(await db.collection("rolePermissions").countDocuments({})).toBe(expectedMappings + 1);

    const approve = await db.collection("permissions").findOne({ key: "benchmark.approve" });
    const teamAdmin = await db.collection("roles").findOne({ name: "team_admin" });
    expect(await db.collection("rolePermissions").countDocuments({ roleId: teamAdmin!._id, permissionId: approve!._id })).toBe(1);
  });
});
