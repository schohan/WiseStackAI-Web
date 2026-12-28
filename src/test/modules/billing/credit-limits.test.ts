/** Monthly credit limits by role, project and person: which one applies, and that no charge passes it. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { BillingRepository } from "../../../lib/features/billing/workflows/accounts/billing.repository.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
  CreditLimitReachedError,
} from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { creditRefusal } from "../../../lib/features/billing/workflows/accounts/credit-refusal.js";
import { spendableCredits } from "../../../lib/features/billing/workflows/accounts/credit-limits.js";
import { migration052CreditLimits } from "../../../lib/db/migrations/052-credit-limits.js";
import { migration053CreditRequests } from "../../../lib/db/migrations/053-credit-requests.js";
import { NOTIFICATIONS_COLLECTION } from "../../../lib/modules/notification/notification.service.js";
import { PERMISSION_DEFINITIONS, ROLE_DEFINITIONS, type RoleName } from "../../../lib/modules/rbac/rbac.schema.js";
import { GET as getBalance } from "../../../pages/api/orgs/[orgId]/billing/balance.js";
import { GET as getLimits, PUT as putLimit } from "../../../pages/api/orgs/[orgId]/billing/limits.js";
import { POST as postRequest } from "../../../pages/api/orgs/[orgId]/billing/requests/index.js";
import { POST as answerRequest } from "../../../pages/api/orgs/[orgId]/billing/requests/[requestId].js";

const signedIn = vi.hoisted(() => ({ id: "" }));
const ref = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../../lib/db-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/db-config")>()),
  getMongoDb: () => ref.db,
}));
vi.mock("../../../lib/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: async () => ({
        user: { id: signedIn.id, email: "member@example.com", emailVerified: true },
        session: { id: "s", userId: signedIn.id },
      }),
    },
  }),
}));

let db: Db;
let orgId: ObjectId;
let projectId: ObjectId;
let admin: ObjectId;
let roles: Record<string, ObjectId>;

beforeAll(async () => {
  db = await setupTestDb();
  ref.db = db;
  await migration052CreditLimits.up(db);
  await migration053CreditRequests.up(db);
});
afterAll(teardownTestDb);

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
  projectId = new ObjectId();
  await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", status: "active" });
  const permissions = PERMISSION_DEFINITIONS.map(({ key }) => ({ _id: new ObjectId(), key }));
  await db.collection("permissions").insertMany(permissions);
  roles = {};
  for (const role of ROLE_DEFINITIONS) {
    roles[role.name] = new ObjectId();
    await db.collection("roles").insertOne({ _id: roles[role.name], name: role.name });
    await db.collection("rolePermissions").insertMany(
      role.permissions.map((key) => ({
        roleId: roles[role.name],
        permissionId: permissions.find((permission) => permission.key === key)!._id,
      })),
    );
  }
  await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: orgId, plan: "enterprise", creditBalance: 10_000, status: "active", createdAt: new Date(),
  });
  admin = await person("org_admin");
  await db.collection("projects").insertOne({ _id: projectId, organizationId: orgId, name: "Support bot", visibility: "org", createdBy: admin });
});

async function person(...held: RoleName[]) {
  const userId = new ObjectId();
  await db.collection("users").insertOne({ _id: userId, name: held.join(" "), email: `${userId}@example.com` });
  await db.collection("memberships").insertMany(
    held.map((role) => ({
      userId, organizationId: orgId, roleId: roles[role], status: "active",
      teamId: role.startsWith("team") ? new ObjectId() : null,
    })),
  );
  return userId;
}

const call = (route: typeof getLimits, userId: ObjectId, body?: object, query = "", org = orgId) => {
  signedIn.id = userId.toString();
  return route({
    params: { orgId: org.toString() },
    request: new Request(`http://localhost/api${query}`, body && { method: "PUT", body: JSON.stringify(body) }),
  } as never);
};
async function setLimit(scope: "role" | "project" | "user", targetId: ObjectId, monthlyCredits?: number | null) {
  const res = await call(putLimit, admin, { scope, targetId: targetId.toString(), monthlyCredits });
  expect(res.status, await res.clone().text()).toBe(200);
}
const charge = (userId: ObjectId, amount: number, project?: ObjectId) =>
  new BillingRepository(db, orgId).deductCredits(amount, "quick_compare", {
    attribution: { createdBy: userId, projectId: project ?? null },
  });
const left = async (userId: ObjectId) => (await spendableCredits(db, orgId, { userId })).person?.left ?? null;
const balance = () => new BillingRepository(db, orgId).getBalance();
const notices = () => db.collection(NOTIFICATIONS_COLLECTION).find({ eventType: "credits.limit" }).toArray();

describe("which limit applies", () => {
  it("is none until an admin sets one", async () => {
    const member = await person("org_member");
    await charge(member, 9_000);
    expect(await spendableCredits(db, orgId, { userId: member, projectId })).toMatchObject({
      balance: 1_000, available: 1_000, person: null, project: null,
    });
  });

  it("is each person's own, for a role", async () => {
    const [ann, bo] = [await person("org_member"), await person("org_member")];
    await setLimit("role", roles.org_member, 100);
    await charge(ann, 100);
    expect(await left(ann)).toBe(0);
    expect(await left(bo)).toBe(100);
  });

  it("is the highest of several roles, and none when one of them has none", async () => {
    const both = await person("org_member", "team_member");
    await setLimit("role", roles.org_member, 100);
    expect(await left(both)).toBeNull();
    await setLimit("role", roles.team_member, 300);
    expect(await left(both)).toBe(300);
  });

  it("leaves out roles that can't spend", async () => {
    const both = await person("viewer", "team_member");
    await setLimit("role", roles.team_member, 300);
    expect(await left(both)).toBe(300);
  });

  it("is a person's own limit before their role's, or no limit", async () => {
    const member = await person("org_member");
    await setLimit("role", roles.org_member, 100);
    await setLimit("user", member, 40);
    expect(await left(member)).toBe(40);
    await setLimit("user", member, null);
    expect(await left(member)).toBeNull();
    await setLimit("user", member);
    expect(await left(member)).toBe(100);
  });

  it("never holds back an admin, except in a project with a limit", async () => {
    await setLimit("role", roles.org_member, 1);
    await setLimit("project", projectId, 50);
    await charge(admin, 500);
    await expect(charge(admin, 51, projectId)).rejects.toThrow(/project "Support bot"/);
  });

  it("stays with someone who left, for work they scheduled", async () => {
    const member = await person("org_member");
    await setLimit("role", roles.org_member, 10);
    await db.collection("memberships").updateMany({ userId: member }, { $set: { status: "deleted" } });
    await expect(charge(member, 11)).rejects.toThrow(CreditLimitReachedError);
  });
});

describe("a charge", () => {
  it("that doesn't fit is refused and takes nothing", async () => {
    const member = await person("org_member");
    await setLimit("user", member, 50);
    await charge(member, 30);
    const err = await charge(member, 21).catch((e) => e);
    expect(creditRefusal(err)).toMatchObject({
      code: "CREDIT_LIMIT_REACHED", balance: 20, required: 21, limit: { scope: "person", limit: 50, used: 30, left: 20 },
    });
    expect(err.message).toBe(
      "Monthly credit limit reached: this needs 21 and 20 of your 50 are left this month. Ask an organization admin for more.",
    );
    expect(await balance()).toBe(9_970);
    expect(await charge(member, 20)).toBe(9_950);
  });

  it("counts everyone toward a project's limit", async () => {
    const [ann, bo] = [await person("org_member"), await person("org_member")];
    await setLimit("project", projectId, 50);
    await charge(ann, 30, projectId);
    await expect(charge(bo, 21, projectId)).rejects.toThrow(/its 50 are left/);
    await charge(bo, 21);
  });

  it("gives a refunded run's credits back", async () => {
    const member = await person("org_member");
    await setLimit("user", member, 50);
    await charge(member, 50);
    await new BillingRepository(db, orgId).addCredits(50, "refund", { attribution: { createdBy: member, spendReason: "quick_compare" } });
    expect(await left(member)).toBe(50);
  });

  it("from an earlier month, or a purchase or correction, doesn't count", async () => {
    const member = await person("org_member");
    await setLimit("user", member, 50);
    const row = { organizationId: orgId, createdBy: member, projectId: null };
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
      { ...row, amount: -40, reason: "quick_compare", createdAt: new Date(Date.UTC(2020, 0, 1)) },
      { ...row, amount: -40, reason: "adjustment", createdAt: new Date() },
      { ...row, amount: 40, reason: "top_up", createdAt: new Date() },
    ]);
    expect(await left(member)).toBe(50);
  });

  it("can't pass a limit together with others made at the same time", async () => {
    const member = await person("org_member");
    await setLimit("user", member, 50);
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => charge(member, 10)));
    expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(5);
    for (const row of results) {
      if (row.status === "rejected") expect(row.reason).toBeInstanceOf(CreditLimitReachedError);
    }
    const rows = await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).find({ organizationId: orgId }).toArray();
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(-50);
    expect(await balance()).toBe(9_950);
  });

  it("names the balance when that is what ran out", async () => {
    const member = await person("org_member");
    await setLimit("user", member, 50_000);
    expect(await charge(member, 10_001)).toBeNull();
    expect(await balance()).toBe(10_000);
  });
});

describe("notices", () => {
  it("tell a member at 80% and when a run is stopped, once each", async () => {
    const member = await person("org_member");
    await setLimit("user", member, 100);
    await charge(member, 79);
    expect(await notices()).toEqual([]);
    await charge(member, 1);
    await charge(member, 1);
    await charge(member, 60).catch(() => {});
    await charge(member, 60).catch(() => {});
    const sent = await notices();
    expect(sent.map((row) => [row.userId.toString(), row.severity])).toEqual([
      [member.toString(), "warning"],
      [member.toString(), "critical"],
    ]);
  });

  it("tell admins about a project", async () => {
    await setLimit("project", projectId, 10);
    await charge(await person("org_member"), 10, projectId);
    expect(await notices()).toMatchObject([{ userId: admin, title: "Support bot reached its monthly credit limit" }]);
  });
});

describe("the limits page", () => {
  it("is for organization admins only", async () => {
    for (const role of ["org_member", "team_admin", "viewer"] as const) {
      const member = await person(role);
      expect((await call(getLimits, member)).status).toBe(403);
      expect((await call(putLimit, member, { scope: "user", targetId: member.toString() })).status).toBe(403);
    }
  });

  it("shows what applies to each person and what they used", async () => {
    const member = await person("org_member");
    await setLimit("role", roles.org_member, 100);
    await charge(member, 30, projectId);
    const data = await (await call(getLimits, admin)).json();
    expect(data.roles.map((row: { name: string }) => row.name).sort()).toEqual(["org_member", "team_admin", "team_member"]);
    expect(data.projects).toEqual([{ id: projectId.toString(), name: "Support bot", limit: null, raise: 0, used: 30 }]);
    expect(data.people).toMatchObject([
      { id: member.toString(), limit: 100, source: "role", used: 30 },
      { id: admin.toString(), limit: null, source: "admin", used: 0 },
    ]);
  });

  it("refuses targets from elsewhere, admins, and amounts that aren't whole credits", async () => {
    const other = new ObjectId();
    await db.collection("projects").insertOne({ _id: other, organizationId: new ObjectId(), name: "Theirs" });
    const bad = [
      { scope: "project", targetId: other, monthlyCredits: 5 },
      { scope: "user", targetId: new ObjectId(), monthlyCredits: 5 },
      { scope: "user", targetId: admin, monthlyCredits: 5 },
      { scope: "role", targetId: roles.org_admin, monthlyCredits: 5 },
      { scope: "role", targetId: roles.viewer, monthlyCredits: 5 },
      { scope: "team", targetId: other, monthlyCredits: 5 },
      { scope: "project", targetId: projectId, monthlyCredits: null },
      ...[0, -1, 1.5, "5", 10_000_001].map((monthlyCredits) => ({ scope: "project", targetId: projectId, monthlyCredits })),
    ];
    for (const body of bad) expect((await call(putLimit, admin, body)).status, JSON.stringify(body)).toBe(400);
    expect(await db.collection("creditLimits").countDocuments()).toBe(0);
  });

  it("records each change in the audit log", async () => {
    await setLimit("project", projectId, 10);
    await setLimit("project", projectId);
    const entries = await db.collection("auditLogs").find({ action: "billing.credit_limit_update" }).sort({ _id: 1 }).toArray();
    const limit = { scope: "project", targetId: projectId.toString(), monthlyCredits: 10 };
    expect(entries.map(({ before, after }) => [before, after])).toEqual([[null, limit], [limit, null]]);
  });
});

describe("reading the balance", () => {
  it("includes the caller's own limit, and a project's only when they can open it", async () => {
    const member = await person("org_member");
    const hidden = new ObjectId();
    await db.collection("projects").insertOne({ _id: hidden, organizationId: orgId, name: "Secret", visibility: "private", createdBy: admin });
    await setLimit("user", member, 70);
    await setLimit("project", projectId, 50);
    await setLimit("project", hidden, 5);
    const read = async (id: ObjectId) => (await call(getBalance, member, undefined, `?projectId=${id}`)).json();
    expect(await read(projectId)).toMatchObject({
      balance: 10_000, available: 50, canManage: false, person: { limit: 70 }, project: { limit: 50, projectName: "Support bot" },
    });
    expect(await read(hidden)).toMatchObject({ available: 70, project: null });
  });
});

describe("asking for credits", () => {
  const send = (route: typeof postRequest, userId: ObjectId, body: object, params: object = {}) => {
    signedIn.id = userId.toString();
    return route({
      params: { orgId: orgId.toString(), ...params },
      request: new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) }),
    } as never);
  };
  const ask = (userId: ObjectId, body: object = {}) => send(postRequest, userId, { scope: "person", amount: 30, ...body });
  const answer = (id: string, body: object, userId = admin) => send(answerRequest, userId, body, { requestId: id });
  const open = async () => (await (await call(getLimits, admin)).json()).requests as Array<{ id: string }>;
  const sent = (eventType: string) => db.collection(NOTIFICATIONS_COLLECTION).find({ eventType }).toArray();

  it("raises the limit for this month by what the admin approves", async () => {
    const member = await person("org_member");
    await setLimit("role", roles.org_member, 50);
    await charge(member, 50);
    expect((await ask(member, { reason: " Quarterly report " })).status).toBe(201);
    expect(await sent("credits.requested")).toMatchObject([{ userId: admin, title: "org_member asks for 30 credits" }]);
    const [request] = await open();
    expect(request).toMatchObject({ scope: "person", requestedBy: "org_member", amount: 30, reason: "Quarterly report" });
    await expect(charge(member, 1)).rejects.toThrow(CreditLimitReachedError);

    const res = await answer(request.id, { decision: "approve", credits: 20, note: "Go ahead" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ requests: [], people: [{ limit: 50, raise: 20, used: 50 }, {}] });
    expect(await sent("credits.request_decided")).toMatchObject([
      { userId: member, title: "You can use 20 more credits", message: expect.stringContaining("They wrote: Go ahead") },
    ]);
    await charge(member, 20);
    await expect(charge(member, 1)).rejects.toThrow(/0 of your 70/);

    await db.collection("creditRequests").updateMany({}, { $set: { month: "2020-01" } });
    expect((await spendableCredits(db, orgId, { userId: member })).person?.limit).toBe(50);
  });

  it("raises a project's limit for everyone in it", async () => {
    const [ann, bo] = [await person("org_member"), await person("org_member")];
    await setLimit("project", projectId, 10);
    expect((await ask(ann, { scope: "project", projectId: projectId.toString() })).status).toBe(201);
    await answer((await open())[0].id, { decision: "approve", credits: 30 });
    await charge(bo, 40, projectId);
  });

  it("keeps one open request for each limit, even when sent twice at once", async () => {
    const member = await person("org_member");
    await setLimit("user", member, 5);
    const statuses = (await Promise.all([ask(member), ask(member), ask(member)])).map((res) => res.status).sort();
    expect(statuses).toEqual([201, 409, 409]);
    expect((await ask(member, { scope: "balance" })).status).toBe(201);
    const balanceSeen = await (await call(getBalance, member)).json();
    expect(balanceSeen.requested.sort()).toEqual(["balance", "person"]);
    const first = (await open())[0].id;
    await answer(first, { decision: "decline" });
    expect((await ask(member)).status).toBe(201);
  });

  it("is answered once", async () => {
    const member = await person("org_member");
    await setLimit("user", member, 5);
    await ask(member);
    const [{ id }] = await open();
    const statuses = await Promise.all([1, 2, 3].map(() => answer(id, { decision: "approve", credits: 10 })));
    expect(statuses.map((res) => res.status).sort()).toEqual([200, 409, 409]);
    expect(await left(member)).toBe(15);
  });

  it("ends with the month for a limit, but not for the balance", async () => {
    const member = await person("org_member");
    await setLimit("user", member, 5);
    await ask(member);
    await ask(member, { scope: "balance" });
    const [{ id }] = await open();
    await db.collection("creditRequests").updateOne({ scope: "person" }, { $set: { month: "2020-01" } });
    expect(await open()).toMatchObject([{ scope: "balance" }]);
    expect((await answer(id, { decision: "approve", credits: 10 })).status).toBe(409);
    expect((await ask(member)).status).toBe(201);
  });

  it("about the balance is marked done, and never approved", async () => {
    const member = await person("org_member");
    await ask(member, { scope: "balance" });
    const [{ id }] = await open();
    expect((await answer(id, { decision: "approve", credits: 10 })).status).toBe(409);
    expect((await answer(id, { decision: "done" })).status).toBe(200);
    expect(await balance()).toBe(10_000);
  });

  it("is only for members who can spend, about limits they have, and answered by admins of the same organization", async () => {
    const member = await person("org_member");
    expect((await ask(member)).status).toBe(400);
    expect((await ask(member, { scope: "project", projectId: projectId.toString() })).status).toBe(400);
    await setLimit("user", member, 5);
    expect((await ask(await person("viewer"), { scope: "balance" })).status).toBe(403);
    expect((await ask(admin, { scope: "balance" })).status).toBe(400);
    for (const body of [{ amount: 0 }, { amount: "5" }, { reason: "x".repeat(301) }, { scope: "team" }]) {
      expect((await ask(member, body)).status, JSON.stringify(body)).toBe(400);
    }
    const hidden = new ObjectId();
    await db.collection("projects").insertOne({ _id: hidden, organizationId: orgId, name: "Secret", visibility: "private", createdBy: admin });
    expect((await ask(member, { scope: "project", projectId: hidden.toString() })).status).toBe(404);

    await ask(member);
    const [{ id }] = await open();
    expect((await answer(id, { decision: "approve", credits: 10 }, member)).status).toBe(403);
    const elsewhere = new ObjectId();
    await db.collection("organizations").insertOne({ _id: elsewhere, name: "Other", status: "active" });
    const outsider = new ObjectId();
    await db.collection("memberships").insertOne({ userId: outsider, organizationId: elsewhere, roleId: roles.org_admin, status: "active" });
    const res = await send(answerRequest, outsider, { decision: "approve", credits: 10 }, { orgId: elsewhere.toString(), requestId: id });
    expect(res.status).toBe(409);
    expect(await left(member)).toBe(5);
  });
});
