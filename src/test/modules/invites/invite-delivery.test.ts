import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";

const sent: Array<{ to: string; subject: string; label: string; html: string }> = [];
let nextOutcome: { status: "sent" } | { status: "failed"; reason: string } = { status: "sent" };
vi.mock("../../../lib/shared/email/send-email.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/shared/email/send-email.js")>()),
  sendEmail: async (message: { to: string; subject: string; label: string; html: string }) => {
    sent.push(message);
    return nextOutcome;
  },
}));

const { InviteService } = await import("../../../lib/modules/invites/invite.service.js");
const { InviteAlreadyAcceptedError } = await import("../../../lib/modules/invites/invite.schema.js");
const { OrganizationService } = await import("../../../lib/modules/organization/organization.service.js");
const { NotificationService } = await import("../../../lib/modules/notification/notification.service.js");
const { setMutedEventTypes } = await import("../../../lib/modules/notification/notification-preferences.js");

const orgId = new ObjectId();
const admin = new ObjectId();
const ctx = { actorId: admin, headers: new Headers() };

async function seed() {
  const db = getTestDb();
  await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", slug: "acme", plan: "growth" });
  await db.collection("users").insertOne({ _id: admin, name: "Ada Admin", email: "ada@acme.test" });
}

async function invite(email = "new@acme.test") {
  const db = getTestDb();
  const doc = {
    _id: new ObjectId(),
    organizationId: orgId,
    teamId: null,
    email,
    role: "org_member",
    token: "old-token",
    invitedBy: admin,
    expiresAt: new Date(Date.now() + 86_400_000),
    acceptedAt: null,
    acceptedBy: null,
    createdAt: new Date(),
  };
  await db.collection("invites").insertOne(doc);
  return doc;
}

describe("invite delivery", () => {
  beforeAll(setupTestDb, 60_000);
  afterAll(teardownTestDb);
  beforeEach(async () => {
    await clearTestDb();
    sent.length = 0;
    nextOutcome = { status: "sent" };
    await seed();
  });

  it("records a failed send with its reason instead of hiding it", async () => {
    nextOutcome = { status: "failed", reason: "The email service refused the message (403)." };
    const service = new InviteService(getTestDb(), orgId);
    const delivered = await service.deliverInvite((await invite()) as never);
    expect(delivered.delivery).toMatchObject({ status: "failed", reason: "The email service refused the message (403).", attempts: 1 });
    expect(sent[0]).toMatchObject({ to: "new@acme.test", label: "invite" });
    expect(sent[0].html).toContain("/invites/old-token");
  });

  it("words a colleague's invite with their name and the access, never the role slug", async () => {
    await new InviteService(getTestDb(), orgId).deliverInvite((await invite()) as never);
    expect(sent[0].subject).toBe("Ada Admin invited you to join Acme on WiseStack AI");
    expect(sent[0].html).toContain("as a member.");
    expect(sent[0].html).not.toContain("org_member");
  });

  it("words a superadmin's org_admin invite as a tenant invite, without naming the superadmin", async () => {
    const db = getTestDb();
    const roleId = new ObjectId();
    await db.collection("roles").insertOne({ _id: roleId, name: "superadmin" });
    await db.collection("memberships").insertOne({ userId: admin, roleId, organizationId: null });
    const doc = await invite("owner@acme.test");
    await db.collection("invites").updateOne({ _id: doc._id }, { $set: { role: "org_admin" } });
    await new InviteService(db, orgId).deliverInvite({ ...doc, role: "org_admin" } as never);
    expect(sent[0].subject).toBe("Your Acme workspace on WiseStack AI is ready");
    expect(sent[0].html).toContain("named its administrator");
    expect(sent[0].html).not.toContain("Ada Admin");
    expect(sent[0].html).not.toContain("org_admin");
  });

  it("emails the owner invite when a superadmin creates a tenant for someone without an account", async () => {
    const db = getTestDb();
    const roleId = new ObjectId();
    await db.collection("roles").insertOne({ _id: roleId, name: "superadmin" });
    await db.collection("memberships").insertOne({ userId: admin, roleId, organizationId: null });
    const org = await new OrganizationService(db).createOrganization(
      { name: "Globex", slug: "globex", plan: "growth", ownerEmail: "owner@globex.test" },
      ctx,
    );
    const stored = await db.collection("invites").findOne({ organizationId: org._id, email: "owner@globex.test" });
    expect(stored?.delivery).toMatchObject({ status: "sent", attempts: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "owner@globex.test", subject: "Your Globex workspace on WiseStack AI is ready" });
    expect(sent[0].html).toContain(`/invites/${stored?.token}`);
  });

  it("resends with a new link and a fresh expiry, and logs it", async () => {
    const original = await invite();
    const service = new InviteService(getTestDb(), orgId);
    const resent = await service.resendInvite(original._id, ctx);
    expect(resent.token).not.toBe("old-token");
    expect(resent.expiresAt.getTime()).toBeGreaterThan(original.expiresAt.getTime());
    expect(resent.delivery).toMatchObject({ status: "sent", attempts: 1 });
    expect(sent[0].html).toContain(`/invites/${resent.token}`);
    expect(sent[0].html).not.toContain("old-token");
    const again = await service.resendInvite(original._id, ctx);
    expect(again.delivery?.attempts).toBe(2);
    expect(await getTestDb().collection("auditLogs").countDocuments({ action: "invite.resend" })).toBe(2);
  });

  it("counts seats as distinct active people plus pending invites", async () => {
    const db = getTestDb();
    await db.collection("billingAccounts").insertOne({ organizationId: orgId, plan: "growth", limits: { maxSeats: 3 } });
    const person = new ObjectId();
    const gone = new ObjectId();
    const member = (userId: ObjectId, teamId: ObjectId | null, status = "active") => ({
      organizationId: orgId, userId, teamId, roleId: new ObjectId(), status, createdAt: new Date(), updatedAt: new Date(),
    });
    // Two people, each with an org and a team membership, plus a deactivated member: 2 seats used.
    await db.collection("memberships").insertMany([
      member(admin, null), member(admin, new ObjectId()),
      member(person, null), member(person, new ObjectId()),
      member(gone, null, "deactivated"),
    ]);
    const service = new InviteService(db, orgId);
    await service.createInvite({ email: "third@acme.test", role: "org_member", invitedBy: admin }, ctx);
    await expect(
      service.createInvite({ email: "fourth@acme.test", role: "org_member", invitedBy: admin }, ctx),
    ).rejects.toThrow(/seat limit of 3/);
  });

  it("won't resend an accepted invite", async () => {
    const original = await invite();
    await getTestDb().collection("invites").updateOne({ _id: original._id }, { $set: { acceptedAt: new Date() } });
    await expect(new InviteService(getTestDb(), orgId).resendInvite(original._id, ctx)).rejects.toBeInstanceOf(InviteAlreadyAcceptedError);
  });
});

describe("decision emails", () => {
  beforeAll(setupTestDb, 60_000);
  afterAll(teardownTestDb);
  beforeEach(async () => {
    await clearTestDb();
    sent.length = 0;
    await seed();
  });

  it("emails decision events to unmuted recipients, never mandatory ones muted, with only a title and link", async () => {
    const db = getTestDb();
    const muted = new ObjectId();
    const approver = new ObjectId();
    await db.collection("users").insertMany([
      { _id: muted, email: "muted@acme.test" },
      { _id: approver, email: "approver@acme.test" },
    ]);
    await setMutedEventTypes(db, orgId, muted, ["benchmark.decision.proposed"], "email");
    await setMutedEventTypes(db, orgId, approver, ["benchmark.decision.proposed"], "email");
    await new NotificationService(db, orgId).publish({
      eventType: "benchmark.decision.proposed",
      title: "Model decision awaiting approval",
      message: "GPT X was proposed for Support bot.",
      href: "/app/projects/w1/decide",
      severity: "warning",
      data: {},
      recipients: [admin, muted, approver],
      mandatoryRecipients: [approver],
    });
    expect(sent.map((m) => m.to).sort()).toEqual(["ada@acme.test", "approver@acme.test"]);
    expect(sent[0].subject).toBe("Model decision awaiting approval");
    expect(sent[0].html).toContain("/app/projects/w1/decide");
    // In-app still reached the email-muted member: the channels are muted separately.
    expect(await db.collection("notifications").countDocuments({ userId: muted })).toBe(1);
  });

  it("does not email events outside the decision set", async () => {
    await new NotificationService(getTestDb(), orgId).publish({
      eventType: "benchmark.completed",
      title: "Benchmark completed",
      message: "done",
      href: "/x",
      severity: "info",
      data: {},
      recipients: [admin],
    });
    expect(sent).toHaveLength(0);
  });
});
