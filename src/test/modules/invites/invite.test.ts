import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import { InviteService } from "../../../lib/modules/invites/invite.service.js";
import {
  INVITES_COLLECTION,
  INVITE_TOKEN_HEADER,
  PENDING_INVITE_SIGNUP_MESSAGE,
  INVITE_SIGNUP_EMAIL_MISMATCH_MESSAGE,
  INVITE_LINK_INVALID_MESSAGE,
} from "../../../lib/modules/invites/invite.schema.js";
import { enforcePendingInviteOnSignup } from "../../../lib/modules/invites/signup-guard.js";
import {
  InviteNotFoundError,
  InviteExpiredError,
  InviteAlreadyAcceptedError,
  InviteEmailMismatchError,
} from "../../../lib/modules/invites/invite.schema.js";
import type { InviteDocument } from "../../../lib/modules/invites/invite.schema.js";

let db: Db;

const ORG_ID = new ObjectId();
const TEAM_ID = new ObjectId();
const INVITED_BY = new ObjectId();
const USER_ID = new ObjectId();

function makeRole(overrides?: { name?: string; _id?: ObjectId }) {
  return {
    _id: overrides?._id ?? new ObjectId(),
    name: overrides?.name ?? "org_admin",
    scope: "organization",
    description: "Org admin",
    isSystem: true,
    createdAt: new Date(),
  };
}

function makeOrg(overrides?: { _id?: ObjectId; name?: string }) {
  return {
    _id: overrides?._id ?? new ObjectId(),
    name: overrides?.name ?? "Test Org",
    slug: "test-org",
    status: "active",
    plan: "team",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function makeInvite(overrides?: Partial<InviteDocument>): InviteDocument {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    _id: new ObjectId(),
    organizationId: ORG_ID,
    teamId: null,
    email: "invitee@example.com",
    role: "org_admin",
    token: "test-token-abc",
    invitedBy: INVITED_BY,
    expiresAt,
    acceptedAt: null,
    acceptedBy: null,
    createdAt: now,
    ...overrides,
  } as InviteDocument;
}

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

// ── getInviteByToken ─────────────────────────────────────────────────

describe("InviteService.getInviteByToken()", () => {
  it("should return null for unknown token", async () => {
    const service = new InviteService(db, ORG_ID);
    const result = await service.getInviteByToken("nonexistent-token");
    expect(result).toBeNull();
  });

  it("should return invite details for valid pending invite", async () => {
    const org = makeOrg({ _id: ORG_ID, name: "Acme Corp" });
    await db.collection("organizations").insertOne(org);

    const invite = makeInvite({ token: "valid-token-123" });
    await db.collection(INVITES_COLLECTION).insertOne(invite);

    const service = new InviteService(db, ORG_ID);
    const result = await service.getInviteByToken("valid-token-123");

    expect(result).not.toBeNull();
    expect(result!.email).toBe("invitee@example.com");
    expect(result!.role).toBe("org_admin");
    expect(result!.organizationName).toBe("Acme Corp");
    expect(result!.expired).toBe(false);
    expect(result!.accepted).toBe(false);
  });

  it("should return expired true when invite has expired", async () => {
    const org = makeOrg({ _id: ORG_ID });
    await db.collection("organizations").insertOne(org);

    const invite = makeInvite({
      token: "expired-token",
      expiresAt: new Date(Date.now() - 86400000),
    });
    await db.collection(INVITES_COLLECTION).insertOne(invite);

    const service = new InviteService(db, ORG_ID);
    const result = await service.getInviteByToken("expired-token");

    expect(result).not.toBeNull();
    expect(result!.expired).toBe(true);
    expect(result!.accepted).toBe(false);
  });

  it("should return accepted true when invite already accepted", async () => {
    const org = makeOrg({ _id: ORG_ID });
    await db.collection("organizations").insertOne(org);

    const invite = makeInvite({
      token: "accepted-token",
      acceptedAt: new Date(),
      acceptedBy: new ObjectId(),
    });
    await db.collection(INVITES_COLLECTION).insertOne(invite);

    const service = new InviteService(db, ORG_ID);
    const result = await service.getInviteByToken("accepted-token");

    expect(result).not.toBeNull();
    expect(result!.accepted).toBe(true);
  });

  it("should return organizationName as Unknown when org not found", async () => {
    const invite = makeInvite({
      token: "no-org-token",
      organizationId: new ObjectId(), // org not inserted
    });
    await db.collection(INVITES_COLLECTION).insertOne(invite);

    const service = new InviteService(db, ORG_ID);
    const result = await service.getInviteByToken("no-org-token");

    expect(result).not.toBeNull();
    expect(result!.organizationName).toBe("Unknown");
  });
});

// ── acceptInvite ──────────────────────────────────────────────────────

describe("InviteService.acceptInvite()", () => {
  const ctx = {
    headers: new Headers(),
    actorId: USER_ID,
  };

  beforeEach(async () => {
    // The signed-in user is the address the invite went to (makeInvite's default), in another case.
    await db.collection("users").insertOne({ _id: USER_ID, email: "Invitee@Example.com", name: "Invitee" });
  });

  it("refuses a user whose email is not the invited address, and adds no membership", async () => {
    await db.collection("roles").insertOne(makeRole({ name: "org_admin" }));
    await db.collection(INVITES_COLLECTION).insertOne(makeInvite({ token: "other-email", email: "someone-else@example.com" }));

    const service = new InviteService(db, ORG_ID);
    await expect(service.acceptInvite("other-email", USER_ID, ctx)).rejects.toThrow(InviteEmailMismatchError);

    expect(await db.collection("memberships").countDocuments({ userId: USER_ID })).toBe(0);
    const invite = await db.collection(INVITES_COLLECTION).findOne({ token: "other-email" });
    expect(invite!.acceptedAt).toBeNull();
  });

  it("refuses when the signed-in user has no account record", async () => {
    await db.collection("roles").insertOne(makeRole({ name: "org_admin" }));
    await db.collection(INVITES_COLLECTION).insertOne(makeInvite({ token: "no-user" }));

    const service = new InviteService(db, ORG_ID);
    await expect(service.acceptInvite("no-user", new ObjectId(), ctx)).rejects.toThrow(InviteEmailMismatchError);
  });

  it("should throw InviteNotFoundError for unknown token", async () => {
    const service = new InviteService(db, ORG_ID);
    await expect(
      service.acceptInvite("unknown-token", USER_ID, ctx),
    ).rejects.toThrow(InviteNotFoundError);
    await expect(
      service.acceptInvite("unknown-token", USER_ID, ctx),
    ).rejects.toThrow(/not found/);
  });

  it("should throw InviteExpiredError when invite has expired", async () => {
    const role = makeRole({ name: "org_admin" });
    await db.collection("roles").insertOne(role);

    const invite = makeInvite({
      token: "expired-invite",
      expiresAt: new Date(Date.now() - 86400000),
    });
    await db.collection(INVITES_COLLECTION).insertOne(invite);

    const service = new InviteService(db, ORG_ID);
    await expect(
      service.acceptInvite("expired-invite", USER_ID, ctx),
    ).rejects.toThrow(InviteExpiredError);
    await expect(
      service.acceptInvite("expired-invite", USER_ID, ctx),
    ).rejects.toThrow(/expired/);
  });

  it("should throw InviteAlreadyAcceptedError when invite already accepted", async () => {
    const role = makeRole({ name: "org_admin" });
    await db.collection("roles").insertOne(role);

    const invite = makeInvite({
      token: "already-accepted",
      acceptedAt: new Date(),
      acceptedBy: new ObjectId(),
    });
    await db.collection(INVITES_COLLECTION).insertOne(invite);

    const service = new InviteService(db, ORG_ID);
    await expect(
      service.acceptInvite("already-accepted", USER_ID, ctx),
    ).rejects.toThrow(InviteAlreadyAcceptedError);
    await expect(
      service.acceptInvite("already-accepted", USER_ID, ctx),
    ).rejects.toThrow(/already been accepted/);
  });

  it("should create membership and mark invite accepted on success", async () => {
    const role = makeRole({ name: "org_admin" });
    await db.collection("roles").insertOne(role);

    const invite = makeInvite({ token: "success-token" });
    await db.collection(INVITES_COLLECTION).insertOne(invite);

    const service = new InviteService(db, ORG_ID);
    const accepted = await service.acceptInvite("success-token", USER_ID, ctx);

    expect(accepted).not.toBeNull();
    expect(accepted.acceptedAt).not.toBeNull();
    expect(accepted.acceptedBy).toEqual(USER_ID);

    const updatedInvite = await db
      .collection(INVITES_COLLECTION)
      .findOne({ token: "success-token" });
    expect(updatedInvite!.acceptedAt).not.toBeNull();
    expect(updatedInvite!.acceptedBy).toEqual(USER_ID);

    const membership = await db.collection("memberships").findOne({
      userId: USER_ID,
      organizationId: ORG_ID,
    });
    expect(membership).not.toBeNull();
    expect(membership!.roleId).toEqual(role._id);
    expect(membership!.teamId).toBeNull();
    expect(membership!.createdAt).toBeInstanceOf(Date);
    expect(membership!.updatedAt).toBeInstanceOf(Date);
  });

  it("should write audit log on accept", async () => {
    const role = makeRole({ name: "org_admin" });
    await db.collection("roles").insertOne(role);

    const invite = makeInvite({ token: "audit-token" });
    await db.collection(INVITES_COLLECTION).insertOne(invite);

    const service = new InviteService(db, ORG_ID);
    await service.acceptInvite("audit-token", USER_ID, ctx);

    const auditEntry = await db.collection("auditLogs").findOne({
      action: "member.accept",
      resourceType: "invite",
      resourceId: invite._id,
    });
    expect(auditEntry).not.toBeNull();
    expect(auditEntry!.organizationId).toEqual(ORG_ID);
  });
});

describe("enforcePendingInviteOnSignup()", () => {
  function guardedAuth() {
    return betterAuth({
      baseURL: "http://localhost:4321",
      secret: "test-secret-for-vitest-only",
      database: mongodbAdapter(db, { usePlural: true }),
      emailAndPassword: { enabled: true },
      databaseHooks: {
        user: {
          create: {
            before: async (user, context) => {
              await enforcePendingInviteOnSignup(
                db,
                typeof user.email === "string" ? user.email : "",
                context,
              );
            },
          },
        },
      },
    });
  }

  it("allows signup when the email has no pending invite", async () => {
    const result = await guardedAuth().api.signUpEmail({
      body: {
        email: "new@example.com",
        password: "TestPass!123",
        name: "New User",
      },
    });
    expect(result.user.email).toBe("new@example.com");
  });

  it("rejects signup when a pending invite exists and no invite link was used", async () => {
    await db.collection(INVITES_COLLECTION).insertOne(
      makeInvite({
        email: "pending.invite@example.com",
        token: "pending-token",
      }),
    );

    await expect(
      guardedAuth().api.signUpEmail({
        body: {
          email: "Pending.Invite@example.com",
          password: "TestPass!123",
          name: "Invitee",
        },
      }),
    ).rejects.toThrow(PENDING_INVITE_SIGNUP_MESSAGE);

    const user = await db.collection("users").findOne({
      email: "pending.invite@example.com",
    });
    expect(user).toBeNull();
  });

  it("allows signup when the request carries the matching invite token", async () => {
    await db.collection(INVITES_COLLECTION).insertOne(
      makeInvite({
        email: "linked@example.com",
        token: "matching-token",
      }),
    );

    const result = await guardedAuth().api.signUpEmail({
      body: {
        email: "linked@example.com",
        password: "TestPass!123",
        name: "Linked User",
      },
      headers: new Headers({ [INVITE_TOKEN_HEADER]: "matching-token" }),
    });
    expect(result.user.email).toBe("linked@example.com");
  });

  it("rejects signup through an invite link with a different email, and creates no user", async () => {
    await db.collection(INVITES_COLLECTION).insertOne(
      makeInvite({ email: "invited@example.com", token: "tied-token" }),
    );

    await expect(
      guardedAuth().api.signUpEmail({
        body: {
          email: "someone.else@example.com",
          password: "TestPass!123",
          name: "Someone Else",
        },
        headers: new Headers({ [INVITE_TOKEN_HEADER]: "tied-token" }),
      }),
    ).rejects.toThrow(INVITE_SIGNUP_EMAIL_MISMATCH_MESSAGE);

    expect(
      await db.collection("users").findOne({ email: "someone.else@example.com" }),
    ).toBeNull();
  });

  it("matches the invited email case-insensitively", async () => {
    await db.collection(INVITES_COLLECTION).insertOne(
      makeInvite({ email: "case@example.com", token: "case-token" }),
    );

    const result = await guardedAuth().api.signUpEmail({
      body: { email: "Case@Example.com", password: "TestPass!123", name: "Case" },
      headers: new Headers({ [INVITE_TOKEN_HEADER]: "case-token" }),
    });
    expect(result.user.email).toBe("case@example.com");
  });

  it("rejects signup with an unknown, expired or accepted invite token", async () => {
    await db.collection(INVITES_COLLECTION).insertMany([
      makeInvite({
        email: "old@example.com",
        token: "old-token",
        expiresAt: new Date(Date.now() - 60_000),
      }),
      makeInvite({
        email: "used@example.com",
        token: "used-token",
        acceptedAt: new Date(),
      }),
    ]);

    const auth = guardedAuth();
    for (const [email, token] of [
      ["nobody@example.com", "no-such-token"],
      ["old@example.com", "old-token"],
      ["used@example.com", "used-token"],
    ]) {
      await expect(
        auth.api.signUpEmail({
          body: { email, password: "TestPass!123", name: "X" },
          headers: new Headers({ [INVITE_TOKEN_HEADER]: token }),
        }),
      ).rejects.toThrow(INVITE_LINK_INVALID_MESSAGE);
    }
  });

  it("allows signup when the invite is expired or already accepted", async () => {
    const expired = makeInvite({
      email: "expired@example.com",
      token: "expired-token",
      expiresAt: new Date(Date.now() - 60_000),
    });
    const accepted = makeInvite({
      email: "accepted@example.com",
      token: "accepted-token",
      acceptedAt: new Date(),
    });
    await db.collection(INVITES_COLLECTION).insertMany([expired, accepted]);

    const auth = guardedAuth();
    const expiredUser = await auth.api.signUpEmail({
      body: {
        email: "expired@example.com",
        password: "TestPass!123",
        name: "Expired",
      },
    });
    const acceptedUser = await auth.api.signUpEmail({
      body: {
        email: "accepted@example.com",
        password: "TestPass!123",
        name: "Accepted",
      },
    });
    expect(expiredUser.user.email).toBe("expired@example.com");
    expect(acceptedUser.user.email).toBe("accepted@example.com");
  });
});
