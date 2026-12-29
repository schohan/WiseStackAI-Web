import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext } from "astro";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";

let db: Db;
let viewer: ObjectId;
/** Whether the viewer holds org.manage. */
let orgManager = false;
const orgId = new ObjectId();
const teamId = new ObjectId();
const projectId = new ObjectId();
const roles = { org_admin: new ObjectId(), team_admin: new ObjectId(), team_member: new ObjectId() };
const people = { owner: new ObjectId(), admin: new ObjectId(), teamAdmin: new ObjectId(), otherTeamAdmin: new ObjectId(), member: new ObjectId() };

vi.mock("../../../lib/db-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/db-config")>()),
  getMongoDb: () => db,
}));
vi.mock("../../../lib/middleware", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/middleware")>()),
  requireAuth: async () => ({ user: { id: viewer.toString() } }),
  resolveTenantContext: async () => orgId,
  requirePermission: async (_db: Db, _user: string, _org: ObjectId, key: string) =>
    key === "org.manage" && !orgManager ? new Response(null, { status: 403 }) : undefined,
  getSuperadminUserIds: async () => [],
}));

const org = await import("../../../pages/api/orgs/[orgId]/pass-mark");
const project = await import("../../../pages/api/orgs/[orgId]/projects/[projectId]/pass-mark");
const { getPassMark } = await import("../../../lib/modules/projects/project-pass-mark");
const { ProjectService } = await import("../../../lib/modules/projects/project.service");

const context = (body?: unknown) =>
  ({
    params: { orgId: orgId.toString(), projectId: projectId.toString() },
    request: new Request("http://localhost/api", body === undefined ? {} : { method: "PUT", body: JSON.stringify(body) }),
  }) as unknown as APIContext;
const applied = () => getPassMark(db, orgId, projectId);

beforeAll(async () => {
  db = await setupTestDb();
});
afterAll(async () => {
  await teardownTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  orgManager = false;
  await db.collection("organizations").insertOne({ _id: orgId, name: "O", plan: "enterprise", settings: { governance: { approval: { requireApproval: true } } } });
  await db.collection("projects").insertOne({
    _id: projectId, organizationId: orgId, teamId, name: "P", visibility: "team", createdBy: people.owner, ownerId: people.owner, requirements: { taskType: "general" },
  });
  await db.collection("roles").insertMany(Object.entries(roles).map(([name, _id]) => ({ _id, name })));
  const membership = (userId: ObjectId, roleId: ObjectId, team: ObjectId | null) => ({ organizationId: orgId, userId, roleId, teamId: team, status: "active" });
  await db.collection("memberships").insertMany([
    membership(people.owner, roles.team_member, teamId),
    membership(people.admin, roles.org_admin, null),
    membership(people.teamAdmin, roles.team_admin, teamId),
    membership(people.otherTeamAdmin, roles.team_admin, new ObjectId()),
    membership(people.member, roles.team_member, teamId),
  ]);
});

describe("pass mark", () => {
  it("is 65% until the organization sets one, and a project's own wins", async () => {
    expect(await applied()).toEqual({ percent: 65, source: "default" });
    viewer = people.admin;
    orgManager = true;
    expect((await org.PUT(context({ percent: 70 }))).status).toBe(200);
    expect(await applied()).toEqual({ percent: 70, source: "organization" });
    expect((await project.PUT(context({ percent: 90 }))).status).toBe(200);
    expect(await applied()).toEqual({ percent: 90, source: "project" });
    expect((await project.PUT(context({ percent: null }))).status).toBe(200);
    expect(await applied()).toEqual({ percent: 70, source: "organization" });
    expect((await org.PUT(context({ percent: null }))).status).toBe(200);
    expect(await applied()).toEqual({ percent: 65, source: "default" });
    // The other governance settings stay.
    expect((await db.collection("organizations").findOne({ _id: orgId }))?.settings.governance).toEqual({ approval: { requireApproval: true } });
    const logged = await db.collection("auditLogs").find().sort({ _id: 1 }).toArray();
    expect(logged.map((entry) => entry.action)).toEqual(["org.pass_mark_update", "project.pass_mark_update", "project.pass_mark_update", "org.pass_mark_update"]);
  });

  it("lets only organization admins change the organization's", async () => {
    viewer = people.owner;
    expect((await org.PUT(context({ percent: 70 }))).status).toBe(403);
    expect(await (await org.GET(context())).json()).toEqual({ organization: null, canManage: false });
  });

  it("lets the project's owner, its team's admins and organization admins change the project's", async () => {
    for (const person of [people.owner, people.teamAdmin, people.admin]) {
      viewer = person;
      expect((await project.PUT(context({ percent: 80 }))).status).toBe(200);
    }
    for (const person of [people.member, people.otherTeamAdmin]) {
      viewer = person;
      expect((await project.PUT(context({ percent: 50 }))).status).toBe(403);
      expect(await (await project.GET(context())).json()).toEqual({ project: 80, organization: null, canManage: false });
    }
  });

  it("refuses marks outside 1 to 100, fractions and a missing value", async () => {
    viewer = people.owner;
    orgManager = true;
    for (const body of [{ percent: 0 }, { percent: 101 }, { percent: 70.5 }, { percent: "70" }, {}]) {
      expect((await org.PUT(context(body))).status).toBe(400);
      expect((await project.PUT(context(body))).status).toBe(400);
    }
    expect((await applied()).source).toBe("default");
  });

  it("is kept when the project is cloned", async () => {
    viewer = people.owner;
    await project.PUT(context({ percent: 80 }));
    const copy = await new ProjectService(db, orgId).cloneProject(projectId, "Copy", { actorId: people.owner, headers: new Headers() });
    expect(copy.passMark).toBe(80);
  });
});
