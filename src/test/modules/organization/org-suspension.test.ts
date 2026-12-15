import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import {
  ORG_SUSPENDED_CODE,
  chooseOrgMembership,
  guardSuspendedOrgs,
  isOrgSuspended,
  type SuspensionGuardDeps,
} from "../../../lib/modules/organization/org-suspension.js";
import { runDueDriftScans } from "../../../lib/features/drift/workflows/watch/drift-scheduler.js";
import { DRIFT_CONFIGS_COLLECTION } from "../../../lib/features/drift/workflows/watch/drift.schema.js";

const activeOrg = new ObjectId();
const suspendedOrg = new ObjectId();
const member = new ObjectId();
const twoOrgMember = new ObjectId();
const superadmin = new ObjectId();
const superadminRole = new ObjectId();
const memberRole = new ObjectId();

async function seed(db: Db) {
  await db.collection("organizations").insertMany([
    { _id: activeOrg, name: "Active", status: "active" },
    { _id: suspendedOrg, name: "Suspended", status: "suspended" },
  ]);
  await db.collection("roles").insertMany([
    { _id: superadminRole, name: "superadmin" },
    { _id: memberRole, name: "org_member" },
  ]);
  await db.collection("memberships").insertMany([
    { userId: member, organizationId: suspendedOrg, roleId: memberRole, status: "active" },
    { userId: twoOrgMember, organizationId: suspendedOrg, roleId: memberRole, status: "active" },
    { userId: twoOrgMember, organizationId: activeOrg, roleId: memberRole, status: "active" },
    { userId: superadmin, roleId: superadminRole },
  ]);
}

/** Deps that sign the request in as `userId`, optionally with an API key. */
function signedInAs(userId: ObjectId, apiKey = false): SuspensionGuardDeps {
  const session = { user: { id: userId.toString() }, ...(apiKey ? { apiKey: { organizationId: "x" } } : {}) };
  return { requireAuth: async () => session, getSession: async () => session };
}

const request = (path: string) => new Request(`http://localhost:4321${path}`);

describe("org suspension", () => {
  let db: Db;

  beforeAll(async () => {
    await setupTestDb();
    db = getTestDb();
  });
  afterAll(teardownTestDb);
  beforeEach(async () => {
    await clearTestDb();
    await seed(db);
  });

  it("knows which orgs are suspended", async () => {
    expect(await isOrgSuspended(db, suspendedOrg)).toBe(true);
    expect(await isOrgSuspended(db, activeOrg)).toBe(false);
    await db.collection("organizations").updateOne({ _id: activeOrg }, { $set: { status: "deactivated" } });
    expect(await isOrgSuspended(db, activeOrg)).toBe(true);
  });

  it("opens an org that isn't suspended when the user has one", async () => {
    const chosen = await chooseOrgMembership(db, twoOrgMember);
    expect(chosen?.suspended).toBe(false);
    expect(chosen?.membership.organizationId.toString()).toBe(activeOrg.toString());
    expect((await chooseOrgMembership(db, member))?.suspended).toBe(true);
  });

  describe("org APIs", () => {
    const path = `/api/orgs/${suspendedOrg}/datasets`;

    it("refuse members of a suspended org with ORG_SUSPENDED", async () => {
      const res = await guardSuspendedOrgs(db, path, request(path), signedInAs(member));
      expect(res?.status).toBe(403);
      expect((await res!.json()).code).toBe(ORG_SUSPENDED_CODE);
    });

    it("refuse API keys even when the key's creator is a superadmin", async () => {
      const res = await guardSuspendedOrgs(db, path, request(path), signedInAs(superadmin, true));
      expect(res?.status).toBe(403);
    });

    it("let superadmins in", async () => {
      expect(await guardSuspendedOrgs(db, path, request(path), signedInAs(superadmin))).toBeNull();
    });

    it("leave active orgs alone without looking up the session", async () => {
      const activePath = `/api/orgs/${activeOrg}/datasets`;
      const deps: SuspensionGuardDeps = {
        requireAuth: async () => {
          throw new Error("auth should not be resolved for an active org");
        },
        getSession: async () => null,
      };
      expect(await guardSuspendedOrgs(db, activePath, request(activePath), deps)).toBeNull();
    });
  });

  describe("app pages", () => {
    it("send members of a suspended org to /app/suspended", async () => {
      const res = await guardSuspendedOrgs(db, "/app/projects", request("/app/projects"), signedInAs(member));
      expect(res?.status).toBe(302);
      expect(res?.headers.get("location")).toBe("http://localhost:4321/app/suspended");
    });

    it("don't redirect the suspended page itself", async () => {
      expect(await guardSuspendedOrgs(db, "/app/suspended", request("/app/suspended"), signedInAs(member))).toBeNull();
    });

    it("let members with another active org and superadmins through", async () => {
      expect(await guardSuspendedOrgs(db, "/app", request("/app"), signedInAs(twoOrgMember))).toBeNull();
      expect(await guardSuspendedOrgs(db, "/app", request("/app"), signedInAs(superadmin))).toBeNull();
    });
  });

  it("skips scheduled drift scans for suspended orgs but records their turn", async () => {
    await db.collection(DRIFT_CONFIGS_COLLECTION).insertOne({
      organizationId: suspendedOrg,
      enabled: true,
      schedule: "daily",
    });
    const now = new Date();
    const results = await runDueDriftScans(db, now);
    expect(results).toHaveLength(0);
    const config = await db.collection(DRIFT_CONFIGS_COLLECTION).findOne({ organizationId: suspendedOrg });
    expect(config?.lastScheduledScanAt).toEqual(now);
  });
});
