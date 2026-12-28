/** Who can read the balance, and when billing admins are told that credits run low. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { BillingRepository } from "../../../lib/features/billing/workflows/accounts/billing.repository.js";
import { BILLING_ACCOUNTS_COLLECTION, CREDIT_USAGE_RECORDS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { NOTIFICATIONS_COLLECTION, NotificationService } from "../../../lib/modules/notification/notification.service.js";
import { PERMISSION_DEFINITIONS, ROLE_DEFINITIONS, type RoleName } from "../../../lib/modules/rbac/rbac.schema.js";
import { GET as getBalance } from "../../../pages/api/orgs/[orgId]/billing/balance.js";
import { GET as getCredits } from "../../../pages/api/orgs/[orgId]/billing/credits.js";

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

const DAY = 24 * 60 * 60_000;
let db: Db;
let orgId: ObjectId;
let roles: Record<string, ObjectId>;

beforeAll(async () => {
  db = await setupTestDb();
  ref.db = db;
});
afterAll(teardownTestDb);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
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
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubEnv("BILLING_MOCK_PAYMENTS", "false");
});

async function member(role: RoleName, organizationId = orgId, teamId: ObjectId | null = null) {
  const userId = new ObjectId();
  await db.collection("memberships").insertOne({ userId, organizationId, roleId: roles[role], teamId, status: "active" });
  return userId;
}

const seed = (creditBalance: number, more: object = {}) =>
  db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: orgId,
    plan: "free",
    creditBalance,
    status: "active",
    createdAt: new Date(Date.now() - 30 * DAY),
    ...more,
  });
const spend = (amount: number) => new BillingRepository(db, orgId).deductCredits(amount, "quick_compare");
const notices = () => db.collection(NOTIFICATIONS_COLLECTION).find({ eventType: "credits.low" }).toArray();

async function read(route: typeof getBalance, userId: ObjectId) {
  signedIn.id = userId.toString();
  return route({ params: { orgId: orgId.toString() }, request: new Request("http://localhost/api") } as never);
}

describe("reading the balance", () => {
  it.each(["org_admin", "org_member", "viewer", "team_admin", "team_member"] as const)("%s sees it", async (role) => {
    await seed(200);
    const userId = await member(role, orgId, role.startsWith("team") ? new ObjectId() : null);
    const res = await read(getBalance, userId);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      balance: 200, level: "low", available: 200, person: null, project: null, canManage: role === "org_admin", requested: [],
      canRequest: !["org_admin", "viewer"].includes(role),
    });
  });

  it("is refused to people outside the organization", async () => {
    await seed(200);
    expect((await read(getBalance, new ObjectId())).status).toBe(403);
    expect((await read(getBalance, await member("org_admin", new ObjectId()))).status).toBe(403);
  });

  it("does not open the credit history to members", async () => {
    await seed(200);
    expect((await read(getCredits, await member("org_member"))).status).toBe(403);
  });
});

describe("low credit notices", () => {
  it("tell billing admins once at each level, with how long credits last", async () => {
    const admin = await member("org_admin");
    await member("org_member");
    await seed(300);
    await spend(40);
    expect(await notices()).toEqual([]);
    await spend(30);
    await spend(1);
    let sent = await notices();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ userId: admin, title: "Credits are running low", severity: "warning" });
    // 70 credits in 7 days is 10 a day.
    expect(sent[0].message).toContain("230 credits are left. At last week's pace they last about 23 days.");
    await spend(150);
    sent = await notices();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ title: "Credits are almost used up", severity: "critical" });
  });

  it("send one when many runs are charged at once", async () => {
    await member("org_admin");
    await seed(270);
    await Promise.all(Array.from({ length: 12 }, () => spend(5)));
    expect(await notices()).toHaveLength(1);
  });

  it("are sent when one charge uses everything", async () => {
    await member("org_admin");
    await seed(300);
    await spend(300);
    expect((await notices()).map((notice) => notice.title)).toEqual(["Credits are almost used up"]);
  });

  it("don't repeat within a day after a refund, but do later", async () => {
    await member("org_admin");
    await seed(260);
    const repo = new BillingRepository(db, orgId);
    const passAgain = async () => {
      await repo.addCredits(20, "refund");
      await spend(20);
    };
    await spend(20);
    await passAgain();
    expect(await notices()).toHaveLength(1);
    await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne(
      { organizationId: orgId },
      { $set: { "creditAlerts.low": new Date(Date.now() - DAY - 1000) } },
    );
    await passAgain();
    expect(await notices()).toHaveLength(2);
  });

  const TOP_OFF = {
    enabled: true, threshold: 50, packId: "small", monthlyLimitUsd: 100,
    consent: { userId: new ObjectId(), at: new Date(), text: "I agree" },
  };
  const now = new Date();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  it.each([
    ["on", {}, 0],
    ["off", { enabled: false }, 1],
    ["paused", { paused: { reason: "declined", at: now } }, 1],
    ["at its monthly limit", { limitReportedFor: month }, 1],
  ])("with auto top-off %s", async (_, change, count) => {
    await member("org_admin");
    await seed(260, { autoTopOff: { ...TOP_OFF, ...change } });
    await spend(20);
    expect(await notices()).toHaveLength(count);
  });

  it("never fail the run when they can't be sent", async () => {
    await member("org_admin");
    await seed(260);
    vi.spyOn(NotificationService.prototype, "publish").mockRejectedValue(new Error("mail is down"));
    expect(await spend(20)).toBe(240);
    expect(await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).countDocuments()).toBe(1);
  });
});
