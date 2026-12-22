/**
 * The whole invite workflow through the app's own auth setup (getAuth()), on a replica set like Atlas:
 * an admin invites someone, they sign up through the link, accept, and become a member.
 *
 * invite.test.ts covers the service and the signup guard one at a time with a hand-built auth; this
 * file guards the joins between them, and getAuth()'s database options. Sign-up broke on 2026-12-16
 * because those options turned on transactions that the server could not run, with every unit test green.
 */
import { asyncLocalStorage, withRequestContext } from "../../../lib/request-context.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db, MongoClient } from "mongodb";
import { applySeeds } from "../../../lib/db/seeds/index.js";
import {
  InviteService,
  accountExistsForEmail,
  pendingInvitesForEmail,
  signedOutInviteDestination,
} from "../../../lib/modules/invites/invite.service.js";
import { MembershipService } from "../../../lib/modules/membership/membership.service.js";
import { INVITE_LINK_INVALID_MESSAGE, INVITE_SIGNUP_EMAIL_MISMATCH_MESSAGE, INVITE_TOKEN_HEADER, INVITES_COLLECTION, PENDING_INVITE_SIGNUP_MESSAGE } from "../../../lib/modules/invites/invite.schema.js";
import { InviteExpiredError } from "../../../lib/modules/invites/invite.schema.js";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema.js";

// The app reads its settings when config.ts is first imported, so they are set before any import:
// a database of this file's own on the run's replica set, and the login the superadmin seed needs.
vi.hoisted(async () => {
  const { inject } = await import("vitest");
  const url = new URL(inject("mongoUri"));
  url.pathname = `/invite_workflow_${crypto.randomUUID().slice(0, 8)}`;
  vi.stubEnv("DATABASE_URL", url.toString());
  vi.stubEnv("SUPERADMIN_EMAIL", "superadmin@workflow.test");
  vi.stubEnv("SUPERADMIN_PASSWORD", "Workflow-superadmin-password-1");
});

const ORG_ID = new ObjectId();
const ADMIN_ID = new ObjectId();
const PASSWORD = "Workflow-test-password-1";

let client: MongoClient;
let db: Db;
let auth: Awaited<typeof import("../../../lib/auth.js")>["getAuth"] extends () => infer A ? A : never;

function adminCtx() {
  return { headers: new Headers(), actorId: ADMIN_ID };
}

function signUp(email: string, token?: string) {
  const headers = new Headers();
  if (token) headers.set(INVITE_TOKEN_HEADER, token);
  return auth.api.signUpEmail({ body: { email, password: PASSWORD, name: "Invitee" }, headers });
}

beforeAll(async () => {
  client = new MongoClient(process.env.DATABASE_URL!);
  await client.connect();
  db = client.db();
  await applySeeds(db);
  await db.collection("organizations").insertOne({
    _id: ORG_ID,
    name: "Workflow Org",
    slug: "workflow-org",
    status: "active",
    plan: "team",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const { getAuth } = await import("../../../lib/auth.js");
  auth = getAuth();
});

afterAll(async () => {
  await db.dropDatabase().catch(() => {});
  await client.close();
  const { getMongoClient } = await import("../../../lib/db-config.js");
  await getMongoClient().close();
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  for (const name of [INVITES_COLLECTION, "memberships", AUTH_COLLECTIONS.users, AUTH_COLLECTIONS.accounts, AUTH_COLLECTIONS.sessions]) {
    await db.collection(name).deleteMany({});
  }
});

describe("invite → sign up → accept → member", () => {
  it("turns an invite into an account and an active membership", async () => {
    const invite = await new InviteService(db, ORG_ID).createInvite({ email: "New.Person@Example.com", role: "org_member", invitedBy: ADMIN_ID }, adminCtx());

    // Nobody is signed in when a sign-up starts; its log line still has to name the new user.
    const [signedUp, loggedUser] = await withRequestContext(async () => {
      const result = await signUp("new.person@example.com", invite.token);
      return [result, asyncLocalStorage.getStore()?.userId] as const;
    });
    const userId = new ObjectId(signedUp.user.id);
    expect(loggedUser).toBe(signedUp.user.id);
    expect(await db.collection(AUTH_COLLECTIONS.accounts).countDocuments({ userId })).toBe(1);
    expect(await db.collection(AUTH_COLLECTIONS.sessions).countDocuments({ userId })).toBe(1);

    await new InviteService(db, ORG_ID).acceptInvite(invite.token, userId, { headers: new Headers(), actorId: userId });

    const membership = await db.collection("memberships").findOne({ userId, organizationId: ORG_ID });
    expect(membership).toMatchObject({ status: "active" });
    const accepted = await db.collection(INVITES_COLLECTION).findOne({ _id: invite._id });
    expect(accepted).toMatchObject({ acceptedBy: userId });
    expect(accepted!.acceptedAt).toBeInstanceOf(Date);
  });

  it("refuses to sign up a pending invite's address without the invite's token", async () => {
    await new InviteService(db, ORG_ID).createInvite({ email: "guarded@example.com", role: "org_member", invitedBy: ADMIN_ID }, adminCtx());

    await expect(signUp("guarded@example.com")).rejects.toThrow(PENDING_INVITE_SIGNUP_MESSAGE);
    await expect(signUp("guarded@example.com", "not-the-token")).rejects.toThrow(INVITE_LINK_INVALID_MESSAGE);
    expect(await db.collection(AUTH_COLLECTIONS.users).countDocuments({ email: "guarded@example.com" })).toBe(0);
  });

  it("refuses a sign-up through the invite link with a different email", async () => {
    const invite = await new InviteService(db, ORG_ID).createInvite({ email: "tied@example.com", role: "org_member", invitedBy: ADMIN_ID }, adminCtx());

    await expect(signUp("intruder@example.com", invite.token)).rejects.toThrow(INVITE_SIGNUP_EMAIL_MISMATCH_MESSAGE);
    expect(await db.collection(AUTH_COLLECTIONS.users).countDocuments({ email: "intruder@example.com" })).toBe(0);
    expect(await db.collection(INVITES_COLLECTION).findOne({ _id: invite._id })).toMatchObject({ acceptedAt: null });
  });

  it("lets a removed member join again through a new invite, back on the General team", async () => {
    const service = new InviteService(db, ORG_ID);
    const first = await service.createInvite({ email: "again@example.com", role: "org_member", invitedBy: ADMIN_ID }, adminCtx());
    const userId = new ObjectId((await signUp("again@example.com", first.token)).user.id);
    await service.acceptInvite(first.token, userId, { headers: new Headers(), actorId: userId });

    await new MembershipService(db, ORG_ID).removeUserFromOrg(userId, adminCtx());
    expect(await db.collection("memberships").countDocuments({ userId, status: "active" })).toBe(0);

    // Invited again: the account exists, so the link signs them in, and the dead-end page lists the invite.
    const second = await service.createInvite({ email: "again@example.com", role: "viewer", invitedBy: ADMIN_ID }, adminCtx());
    expect(await accountExistsForEmail(db, "Again@Example.com")).toBe(true);
    const destination = new URL(await signedOutInviteDestination(db, second.token, "again@example.com", "http://app.test"));
    expect(destination.pathname).toBe("/login");
    expect(destination.searchParams.get("redirect")).toBe(`/invites/${second.token}`);
    expect(await pendingInvitesForEmail(db, "again@example.com")).toEqual([
      { token: second.token, role: "viewer", organizationName: "Workflow Org" },
    ]);

    await service.acceptInvite(second.token, userId, { headers: new Headers(), actorId: userId });

    const viewer = await db.collection("roles").findOne({ name: "viewer" });
    const rows = await db.collection("memberships").find({ userId, organizationId: ORG_ID }).toArray();
    const orgRow = rows.find((row) => row.teamId === null);
    expect(orgRow).toMatchObject({ status: "active", roleId: viewer!._id });
    expect(orgRow).not.toHaveProperty("deletedAt");
    expect(rows.filter((row) => row.teamId !== null && row.status === "active")).toHaveLength(1);
    expect(rows).toHaveLength(2);
  });

  it("sends a new address from the invite link to sign-up", async () => {
    const invite = await new InviteService(db, ORG_ID).createInvite({ email: "fresh@example.com", role: "org_member", invitedBy: ADMIN_ID }, adminCtx());
    const destination = new URL(await signedOutInviteDestination(db, invite.token, "fresh@example.com", "http://app.test"));
    expect(destination.pathname).toBe("/register");
    expect(destination.searchParams.get("invite")).toBe(invite.token);
  });

  it("refuses an expired invite and adds no membership", async () => {
    const invite = await new InviteService(db, ORG_ID).createInvite({ email: "late@example.com", role: "org_member", invitedBy: ADMIN_ID }, adminCtx());
    await db.collection(INVITES_COLLECTION).updateOne({ _id: invite._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    // An expired invite no longer guards its address, so the account can be made; joining can't.
    const signedUp = await signUp("late@example.com");
    const userId = new ObjectId(signedUp.user.id);
    await expect(
      new InviteService(db, ORG_ID).acceptInvite(invite.token, userId, { headers: new Headers(), actorId: userId }),
    ).rejects.toThrow(InviteExpiredError);
    expect(await db.collection("memberships").countDocuments({ userId })).toBe(0);
  });
});
