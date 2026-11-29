import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import { ensurePromptTemplateIndexes } from "../../../lib/modules/prompts/prompt.repository.js";
import { PromptTemplateService } from "../../../lib/modules/prompts/prompt.service.js";
import {
  PromptForbiddenError,
  PromptNameConflictError,
  PromptNotFoundError,
  PromptPinnedError,
  PromptVersionNotFoundError,
  type PromptActor,
} from "../../../lib/modules/prompts/prompt.schema.js";
import { TEAMS_COLLECTION } from "../../../lib/modules/teams/team.schema.js";

let db: Db;
let orgId: ObjectId;
const creatorId = new ObjectId();
const otherId = new ObjectId();
const teamId = new ObjectId();
const workspaceId = new ObjectId();

function actor(userId: ObjectId, canManageOrg = false): PromptActor {
  return { userId, canManageOrg, headers: new Headers() };
}

function service() {
  return new PromptTemplateService(db, orgId);
}

beforeAll(async () => {
  db = await setupTestDb();
  await ensurePromptTemplateIndexes(db);
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
  await db.collection(TEAMS_COLLECTION).insertOne({
    _id: teamId,
    organizationId: orgId,
    name: "Support",
    slug: "support",
    createdBy: creatorId,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
});

async function seedRole(name: string, scope: string): Promise<ObjectId> {
  const _id = new ObjectId();
  await db.collection("roles").insertOne({
    _id,
    name,
    scope,
    description: name,
    isSystem: true,
    createdAt: new Date(),
  });
  return _id;
}

async function seedMembership(userId: ObjectId, roleId: ObjectId, membershipTeamId: ObjectId | null) {
  await db.collection("memberships").insertOne({
    _id: new ObjectId(),
    userId,
    organizationId: orgId,
    teamId: membershipTeamId,
    roleId,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

describe("PromptTemplateService", () => {
  it("lists and opens a private prompt for its creator", async () => {
    const svc = service();
    const created = await svc.create(
      { name: "Refund policy", body: "Refund within 30 days.", visibility: "private", presetId: workspaceId.toString() },
      actor(creatorId),
    );

    const listed = await svc.list({ presetId: workspaceId.toString() }, actor(creatorId));
    expect(listed.items.map((item) => item.id)).toContain(created.id);
    expect(listed.items[0]?.canEdit).toBe(true);

    const opened = await svc.get(new ObjectId(created.id), actor(creatorId));
    expect(opened.body).toBe("Refund within 30 days.");
  });

  it("hides a private prompt from another member", async () => {
    const svc = service();
    const created = await svc.create(
      { name: "Refund policy", body: "Secret", visibility: "private" },
      actor(creatorId),
    );

    const listed = await svc.list({}, actor(otherId));
    expect(listed.items.map((item) => item.id)).not.toContain(created.id);
    await expect(svc.get(new ObjectId(created.id), actor(otherId))).rejects.toBeInstanceOf(PromptNotFoundError);
  });

  it("lets an org manager list and edit someone else's private prompt", async () => {
    const svc = service();
    const created = await svc.create(
      { name: "Refund policy", body: "Secret", visibility: "private" },
      actor(creatorId),
    );

    const listed = await svc.list({}, actor(otherId, true));
    const row = listed.items.find((item) => item.id === created.id);
    expect(row?.canEdit).toBe(true);
    expect(row?.adminPrivateNote).toBe(true);

    const updated = await svc.update(
      new ObjectId(created.id),
      { name: "Refund policy", body: "Updated by admin", visibility: "private" },
      actor(otherId, true),
    );
    expect(updated.body).toBe("Updated by admin");
  });

  it("refuses create, update, and delete for a viewer who is also a team member", async () => {
    const viewerRole = await seedRole("viewer", "organization");
    const memberRole = await seedRole("team_member", "team");
    await seedMembership(otherId, viewerRole, null);
    await seedMembership(otherId, memberRole, teamId);

    const svc = service();
    const created = await svc.create(
      { name: "Shared note", body: "Hello", visibility: "org" },
      actor(creatorId),
    );

    await expect(
      svc.create({ name: "Nope", body: "Nope", visibility: "private" }, actor(otherId)),
    ).rejects.toBeInstanceOf(PromptForbiddenError);
    await expect(
      svc.update(
        new ObjectId(created.id),
        { name: "Shared note", body: "Changed", visibility: "org" },
        actor(otherId),
      ),
    ).rejects.toBeInstanceOf(PromptForbiddenError);
    await expect(svc.delete(new ObjectId(created.id), actor(otherId))).rejects.toBeInstanceOf(
      PromptForbiddenError,
    );

    const listed = await svc.list({}, actor(otherId));
    expect(listed.items[0]?.canEdit).toBe(false);
  });

  it("allows create, update, and delete when that viewer also manages the organization", async () => {
    const viewerRole = await seedRole("viewer", "organization");
    const memberRole = await seedRole("team_member", "team");
    await seedMembership(otherId, viewerRole, null);
    await seedMembership(otherId, memberRole, teamId);

    const svc = service();
    const created = await svc.create(
      { name: "Admin prompt", body: "Hello", visibility: "private" },
      actor(otherId, true),
    );
    const updated = await svc.update(
      new ObjectId(created.id),
      { name: "Admin prompt", body: "Changed", visibility: "private" },
      actor(otherId, true),
    );
    expect(updated.body).toBe("Changed");
    await svc.delete(new ObjectId(created.id), actor(otherId, true));
    await expect(svc.get(new ObjectId(created.id), actor(otherId, true))).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
  });

  it("lists a team prompt for a member of that team", async () => {
    const memberRole = await seedRole("team_member", "team");
    await seedMembership(otherId, memberRole, teamId);
    const svc = service();
    const created = await svc.create(
      {
        name: "Support greeting",
        body: "Hello from support",
        visibility: "team",
        teamId: teamId.toString(),
      },
      actor(creatorId, true),
    );

    const listed = await svc.list({}, actor(otherId));
    const row = listed.items.find((item) => item.id === created.id);
    expect(row?.teamName).toBe("Support");
    expect(row?.canEdit).toBe(false);
  });

  it("hides a team prompt from an org member who is not on that team", async () => {
    const svc = service();
    const created = await svc.create(
      {
        name: "Support greeting",
        body: "Hello from support",
        visibility: "team",
        teamId: teamId.toString(),
      },
      actor(creatorId, true),
    );

    const listed = await svc.list({}, actor(otherId));
    expect(listed.items.map((item) => item.id)).not.toContain(created.id);
    await expect(svc.get(new ObjectId(created.id), actor(otherId))).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
  });

  it("lists an organization prompt for any member", async () => {
    const svc = service();
    const created = await svc.create(
      { name: "Incident summary", body: "Summarize the incident", visibility: "org" },
      actor(creatorId),
    );
    const listed = await svc.list({}, actor(otherId));
    expect(listed.items.map((item) => item.id)).toContain(created.id);
  });

  it("omits team prompts when membership lookup throws and still returns private and org prompts", async () => {
    const svc = service();
    const mine = await svc.create(
      { name: "Mine", body: "private text", visibility: "private" },
      actor(creatorId),
    );
    const org = await svc.create(
      { name: "Org wide", body: "org text", visibility: "org" },
      actor(creatorId),
    );
    const team = await svc.create(
      { name: "Team only", body: "team text", visibility: "team", teamId: teamId.toString() },
      actor(creatorId, true),
    );

    const failing = new PromptTemplateService(db, orgId, {
      loadMemberships: async () => {
        throw new Error("directory down");
      },
    });
    const listed = await failing.list({}, actor(creatorId));
    const ids = listed.items.map((item) => item.id);
    expect(listed.teamDirectoryError).toBe(true);
    expect(ids).toContain(mine.id);
    expect(ids).toContain(org.id);
    expect(ids).not.toContain(team.id);
  });

  it("keeps the org manager bypass for private prompts when membership lookup throws", async () => {
    const svc = service();
    const secret = await svc.create(
      { name: "Secret", body: "private", visibility: "private" },
      actor(creatorId),
    );
    await svc.create(
      { name: "Team only", body: "team", visibility: "team", teamId: teamId.toString() },
      actor(creatorId, true),
    );
    const failing = new PromptTemplateService(db, orgId, {
      loadMemberships: async () => {
        throw new Error("directory down");
      },
    });
    const listed = await failing.list({}, actor(otherId, true));
    expect(listed.items.map((item) => item.name)).toEqual(["Secret"]);
    expect(listed.items[0]?.id).toBe(secret.id);
    expect(listed.teamDirectoryError).toBe(true);
  });

  it("rejects a second private prompt with the same name", async () => {
    const svc = service();
    await svc.create({ name: "Refund policy", body: "One", visibility: "private" }, actor(creatorId));
    await expect(
      svc.create({ name: "Refund policy", body: "Two", visibility: "private" }, actor(creatorId)),
    ).rejects.toThrow('A prompt named "Refund policy" already exists for this sharing setting.');
  });

  it("treats names that differ only by case as the same name", async () => {
    const svc = service();
    await svc.create({ name: "Refund policy", body: "One", visibility: "private" }, actor(creatorId));
    await expect(
      svc.create({ name: "refund policy", body: "Two", visibility: "private" }, actor(creatorId)),
    ).rejects.toBeInstanceOf(PromptNameConflictError);
  });

  it("retries duplicate names through copy 2", async () => {
    const svc = service();
    const original = await svc.create(
      { name: "Guide", body: "Body", visibility: "org" },
      actor(creatorId),
    );
    await svc.create({ name: "Guide copy", body: "Taken", visibility: "private" }, actor(otherId));

    const copy = await svc.duplicate(new ObjectId(original.id), actor(otherId), workspaceId.toString());
    expect(copy.name).toBe("Guide copy 2");
    expect(copy.visibility).toBe("private");
    expect(copy.createdBy).toBe(otherId.toString());
    expect(copy.presetId).toBe(workspaceId.toString());
    expect(copy.body).toBe("Body");
    expect(copy.canEdit).toBe(true);
  });

  it("returns no provenance when the template id is omitted and 404 when it is unreadable", async () => {
    const svc = service();
    const created = await svc.create(
      { name: "Refund policy", body: "Refund within 30 days.", visibility: "private" },
      actor(creatorId),
    );

    await expect(svc.resolveForRun(undefined, "anything", actor(otherId))).resolves.toEqual({});
    await expect(
      svc.resolveForRun(created.id, "Refund within 30 days.", actor(otherId)),
    ).rejects.toBeInstanceOf(PromptNotFoundError);

    const bound = await svc.resolveForRun(created.id, "Refund within 30 days.", actor(creatorId));
    expect(bound.promptTemplateEdited).toBe(false);
    const edited = await svc.resolveForRun(created.id, "Changed", actor(creatorId));
    expect(edited.promptTemplateEdited).toBe(true);

    expect(await svc.provenanceLine(new ObjectId(created.id), false, actor(otherId))).toBe(
      "From a prompt you can't access",
    );
    expect(await svc.provenanceLine(new ObjectId(created.id), true, actor(creatorId))).toBe(
      "Edited from Refund policy",
    );
  });

  it("adds a version when the text changes, never on a rename, and keeps old text readable", async () => {
    const svc = service();
    const created = await svc.create({ name: "Support", body: "Answer briefly.", visibility: "private" }, actor(creatorId));
    expect(created.version).toBe(1);
    const id = new ObjectId(created.id);

    const renamed = await svc.update(id, { name: "Support v1", body: "Answer briefly.", visibility: "private" }, actor(creatorId));
    expect(renamed.version).toBe(1);

    const changed = await svc.update(
      id,
      { name: "Support v1", body: "Answer from {{context}}: {{question}}", visibility: "private" },
      actor(creatorId),
    );
    expect(changed.version).toBe(2);
    expect(changed.versions.map((entry) => entry.version)).toEqual([2, 1]);

    expect((await svc.getVersion(id, 1, actor(creatorId))).body).toBe("Answer briefly.");
    expect(await svc.getVersion(id, 2, actor(creatorId))).toMatchObject({ version: 2, currentVersion: 2 });
    await expect(svc.getVersion(id, 9, actor(creatorId))).rejects.toBeInstanceOf(PromptVersionNotFoundError);
    await expect(svc.getVersion(id, 1, actor(otherId))).rejects.toBeInstanceOf(PromptNotFoundError);
  });

  it("blocks deleting a pinned prompt and lists the workspaces that pin it", async () => {
    const svc = service();
    const created = await svc.create({ name: "Pinned", body: "Hello", visibility: "private" }, actor(creatorId));
    const id = new ObjectId(created.id);
    await db.collection("presets").insertOne({
      _id: workspaceId,
      organizationId: orgId,
      name: "Receipts",
      pinnedPrompt: { templateId: id, version: 1, pinnedAt: new Date(), pinnedBy: creatorId },
    });

    expect(await svc.pinnedBy(id, actor(creatorId))).toEqual([
      { id: workspaceId.toString(), name: "Receipts", version: 1 },
    ]);
    await expect(svc.delete(id, actor(creatorId))).rejects.toBeInstanceOf(PromptPinnedError);

    await db.collection("presets").updateOne({ _id: workspaceId }, { $unset: { pinnedPrompt: "" } });
    await expect(svc.delete(id, actor(creatorId))).resolves.toBeUndefined();
  });

  it("binds a run to a version and treats filled slots as unedited", async () => {
    const svc = service();
    const created = await svc.create({ name: "Slots", body: "Q: {{question}}", visibility: "private" }, actor(creatorId));

    const filled = await svc.resolveForRun(created.id, "Q: Why?", actor(creatorId), {
      version: 1,
      variables: { question: "Why?" },
    });
    expect(filled).toMatchObject({ promptTemplateEdited: false, promptTemplateVersion: 1, promptVariables: { question: "Why?" } });

    const changed = await svc.resolveForRun(created.id, "Q: Why? Be brief.", actor(creatorId), {
      version: 1,
      variables: { question: "Why?" },
    });
    expect(changed.promptTemplateEdited).toBe(true);
  });
});
