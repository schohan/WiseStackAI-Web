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
  PromptValidationError,
  PromptVersionConflictError,
  PromptVersionNotFoundError,
  type PromptActor,
} from "../../../lib/modules/prompts/prompt.schema.js";

let db: Db;
let orgId: ObjectId;
const creatorId = new ObjectId();
const otherId = new ObjectId();
/** Open to the whole org. */
let projectId: ObjectId;
/** Another project in the same org. */
let otherProjectId: ObjectId;
/** Visible only to its creator. */
let privateProjectId: ObjectId;

function actor(userId: ObjectId, canManageOrg = false): PromptActor {
  return { userId, canManageOrg, headers: new Headers() };
}

function service() {
  return new PromptTemplateService(db, orgId);
}

async function seedProject(visibility: "org" | "private", name: string): Promise<ObjectId> {
  const { insertedId } = await db.collection("projects").insertOne({
    organizationId: orgId,
    teamId: null,
    name,
    requirements: { taskType: "general" },
    visibility,
    createdBy: creatorId,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return insertedId;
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
  projectId = await seedProject("org", "Receipts");
  otherProjectId = await seedProject("org", "Billing");
  privateProjectId = await seedProject("private", "Draft ideas");
});

async function seedRole(name: string, scope: string): Promise<ObjectId> {
  const _id = new ObjectId();
  await db.collection("roles").insertOne({ _id, name, scope, description: name, isSystem: true, createdAt: new Date() });
  return _id;
}

async function seedMembership(userId: ObjectId, roleId: ObjectId) {
  await db.collection("memberships").insertOne({
    _id: new ObjectId(),
    userId,
    organizationId: orgId,
    teamId: null,
    roleId,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

const inProject = (id: ObjectId, name: string, body: string) => ({ projectId: id.toString(), name, body });

describe("PromptTemplateService", () => {
  it("shares a prompt with everyone who can open its project", async () => {
    const svc = service();
    const created = await svc.create(inProject(projectId, "Refund policy", "Refund within 30 days."), actor(creatorId));

    const mine = await svc.list({ projectId: projectId.toString() }, actor(creatorId));
    expect(mine.items.map((item) => item.id)).toEqual([created.id]);
    expect(mine.items[0]?.canEdit).toBe(true);

    const theirs = await svc.list({ projectId: projectId.toString() }, actor(otherId));
    expect(theirs.items.map((item) => item.id)).toEqual([created.id]);
    expect(theirs.items[0]?.canEdit).toBe(false);
    expect((await svc.get(new ObjectId(created.id), actor(otherId))).body).toBe("Refund within 30 days.");
  });

  it("keeps prompts inside their project", async () => {
    const svc = service();
    await svc.create(inProject(projectId, "Refund policy", "One"), actor(creatorId));
    const listed = await svc.list({ projectId: otherProjectId.toString() }, actor(creatorId));
    expect(listed.items).toEqual([]);
  });

  it("requires a project to list or create", async () => {
    const svc = service();
    await expect(svc.list({ projectId: null }, actor(creatorId))).rejects.toBeInstanceOf(PromptValidationError);
    await expect(svc.create({ projectId: "", name: "x", body: "y" }, actor(creatorId))).rejects.toBeInstanceOf(
      PromptValidationError,
    );
  });

  it("hides a private project's prompts from other members, admins included", async () => {
    const svc = service();
    const created = await svc.create(inProject(privateProjectId, "Secret", "Hidden"), actor(creatorId));

    await expect(svc.list({ projectId: privateProjectId.toString() }, actor(otherId))).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
    await expect(svc.get(new ObjectId(created.id), actor(otherId, true))).rejects.toBeInstanceOf(PromptNotFoundError);
    await expect(
      svc.create(inProject(privateProjectId, "Mine", "Nope"), actor(otherId)),
    ).rejects.toBeInstanceOf(PromptNotFoundError);
  });

  it("lets an org manager edit someone else's prompt in a shared project", async () => {
    const svc = service();
    const created = await svc.create(inProject(projectId, "Refund policy", "Original"), actor(creatorId));
    const updated = await svc.update(
      new ObjectId(created.id),
      { name: "Refund policy", body: "Updated by admin" },
      actor(otherId, true),
    );
    expect(updated.body).toBe("Updated by admin");
  });

  it("refuses create, update, and delete for an org viewer", async () => {
    await seedMembership(otherId, await seedRole("viewer", "organization"));
    const svc = service();
    const created = await svc.create(inProject(projectId, "Shared note", "Hello"), actor(creatorId));

    await expect(svc.create(inProject(projectId, "Nope", "Nope"), actor(otherId))).rejects.toBeInstanceOf(
      PromptForbiddenError,
    );
    await expect(
      svc.update(new ObjectId(created.id), { name: "Shared note", body: "Changed" }, actor(otherId)),
    ).rejects.toBeInstanceOf(PromptForbiddenError);
    await expect(svc.delete(new ObjectId(created.id), actor(otherId))).rejects.toBeInstanceOf(PromptForbiddenError);
  });

  it("allows create, update, and delete when that viewer also manages the organization", async () => {
    await seedMembership(otherId, await seedRole("viewer", "organization"));
    const svc = service();
    const created = await svc.create(inProject(projectId, "Admin prompt", "Hello"), actor(otherId, true));
    const updated = await svc.update(
      new ObjectId(created.id),
      { name: "Admin prompt", body: "Changed" },
      actor(otherId, true),
    );
    expect(updated.body).toBe("Changed");
    await svc.delete(new ObjectId(created.id), actor(otherId, true));
    await expect(svc.get(new ObjectId(created.id), actor(otherId, true))).rejects.toBeInstanceOf(PromptNotFoundError);
  });

  it("makes names unique per project, ignoring case", async () => {
    const svc = service();
    await svc.create(inProject(projectId, "Refund policy", "One"), actor(creatorId));
    await expect(svc.create(inProject(projectId, "refund policy", "Two"), actor(otherId))).rejects.toBeInstanceOf(
      PromptNameConflictError,
    );
    await expect(svc.create(inProject(projectId, "Refund policy", "Two"), actor(creatorId))).rejects.toThrow(
      'A prompt named "Refund policy" already exists in this project.',
    );
    await expect(svc.create(inProject(otherProjectId, "Refund policy", "Two"), actor(creatorId))).resolves.toMatchObject({
      projectId: otherProjectId.toString(),
    });
  });

  it("duplicates within the project and retries names through copy 2", async () => {
    const svc = service();
    const original = await svc.create(inProject(projectId, "Guide", "Body"), actor(creatorId));
    await svc.create(inProject(projectId, "Guide copy", "Taken"), actor(otherId));

    const copy = await svc.duplicate(new ObjectId(original.id), actor(otherId));
    expect(copy).toMatchObject({
      name: "Guide copy 2",
      createdBy: otherId.toString(),
      projectId: projectId.toString(),
      body: "Body",
      canEdit: true,
    });
  });

  it("binds runs only to readable prompts from the run's own project", async () => {
    const svc = service();
    const created = await svc.create(inProject(privateProjectId, "Refund policy", "Refund within 30 days."), actor(creatorId));

    await expect(svc.resolveForRun(undefined, "anything", actor(otherId))).resolves.toEqual({});
    await expect(svc.resolveForRun(created.id, "Refund within 30 days.", actor(otherId))).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
    await expect(
      svc.resolveForRun(created.id, "Refund within 30 days.", actor(creatorId), { projectId: projectId.toString() }),
    ).rejects.toBeInstanceOf(PromptNotFoundError);

    const bound = await svc.resolveForRun(created.id, "Refund within 30 days.", actor(creatorId), {
      projectId: privateProjectId.toString(),
    });
    expect(bound.promptTemplateEdited).toBe(false);
    expect((await svc.resolveForRun(created.id, "Changed", actor(creatorId))).promptTemplateEdited).toBe(true);

    expect(await svc.provenanceLine(new ObjectId(created.id), false, actor(otherId))).toBe("From a prompt you can't access");
    expect(await svc.provenanceLine(new ObjectId(created.id), true, actor(creatorId))).toBe("Edited from Refund policy");
  });

  it("adds a version when the text changes, never on a rename, and keeps old text readable", async () => {
    const svc = service();
    const created = await svc.create(inProject(projectId, "Support", "Answer briefly."), actor(creatorId));
    expect(created.version).toBe(1);
    const id = new ObjectId(created.id);

    const renamed = await svc.update(id, { name: "Support v1", body: "Answer briefly." }, actor(creatorId));
    expect(renamed.version).toBe(1);

    const changed = await svc.update(id, { name: "Support v1", body: "Answer from {{context}}: {{question}}" }, actor(creatorId));
    expect(changed.version).toBe(2);
    expect(changed.versions.map((entry) => entry.version)).toEqual([2, 1]);

    expect((await svc.getVersion(id, 1, actor(creatorId))).body).toBe("Answer briefly.");
    expect(await svc.getVersion(id, 2, actor(creatorId))).toMatchObject({ version: 2, currentVersion: 2 });
    await expect(svc.getVersion(id, 9, actor(creatorId))).rejects.toBeInstanceOf(PromptVersionNotFoundError);
  });

  it("refuses new text when someone saved another version first, but not a rename", async () => {
    const svc = service();
    const created = await svc.create(inProject(projectId, "Support", "One"), actor(creatorId));
    const id = new ObjectId(created.id);
    await svc.update(id, { name: "Support", body: "Two", baseVersion: 1 }, actor(creatorId));

    const late = svc.update(id, { name: "Support", body: "Mine", baseVersion: 1 }, actor(creatorId));
    await expect(late).rejects.toBeInstanceOf(PromptVersionConflictError);
    await expect(late).rejects.toMatchObject({ currentVersion: 2 });

    const renamed = await svc.update(id, { name: "Help desk", baseVersion: 1 }, actor(creatorId));
    expect(renamed).toMatchObject({ name: "Help desk", body: "Two", version: 2 });
  });

  it("never gives two simultaneous saves the same version number", async () => {
    const svc = service();
    const created = await svc.create(inProject(projectId, "Race", "One"), actor(creatorId));
    const id = new ObjectId(created.id);
    await Promise.allSettled(["A", "B", "C", "D"].map((body) => svc.update(id, { name: "Race", body }, actor(creatorId))));
    const saved = await svc.get(id, actor(creatorId));
    const numbers = saved.versions.map((entry) => entry.version);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect((await svc.getVersion(id, saved.version, actor(creatorId))).body).toBe(saved.body);
  });

  it("offers only a project's own prompts as its default", async () => {
    const svc = service();
    const created = await svc.create(inProject(projectId, "Support", "One"), actor(creatorId));
    const id = new ObjectId(created.id);
    await expect(svc.getProjectVersion(id, 1, projectId, actor(creatorId))).resolves.toMatchObject({ body: "One" });
    await expect(svc.getProjectVersion(id, 1, otherProjectId, actor(creatorId))).rejects.toBeInstanceOf(PromptNotFoundError);
  });

  it("blocks deleting a default prompt and says which projects use it", async () => {
    const svc = service();
    const created = await svc.create(inProject(projectId, "Pinned", "Hello"), actor(creatorId));
    const id = new ObjectId(created.id);
    await db.collection("projects").updateOne(
      { _id: projectId },
      { $set: { pinnedPrompt: { templateId: id, version: 1, pinnedAt: new Date(), pinnedBy: creatorId } } },
    );

    expect((await svc.usage(id, actor(creatorId))).defaults).toEqual([{ id: projectId.toString(), name: "Receipts", version: 1 }]);
    await expect(svc.delete(id, actor(creatorId))).rejects.toThrow("This prompt can't be deleted: it is the project's default prompt.");

    await db.collection("projects").updateOne({ _id: projectId }, { $unset: { pinnedPrompt: "" } });
    await expect(svc.delete(id, actor(creatorId))).resolves.toBeUndefined();
  });

  it("blocks deleting a prompt that a live benchmark sends, but not one only past runs sent", async () => {
    const svc = service();
    const created = await svc.create(inProject(projectId, "In use", "Hello"), actor(creatorId));
    const id = new ObjectId(created.id);
    const promptChoice = { templateId: created.id, version: 1 };
    const benchmark = new ObjectId();
    await db.collection("benchmarks").insertMany([
      { _id: benchmark, organizationId: orgId, projectId, kind: "definition", name: "Tone", status: "active", promptChoice },
      { organizationId: orgId, projectId, kind: "run", status: "completed", promptChoice },
    ]);

    expect((await svc.usage(id, actor(creatorId))).benchmarks).toEqual([{ id: benchmark.toString(), name: "Tone", version: 1 }]);
    const blocked = svc.delete(id, actor(creatorId));
    await expect(blocked).rejects.toBeInstanceOf(PromptPinnedError);
    await expect(blocked).rejects.toThrow("This prompt can't be deleted: a benchmark uses it.");

    await db.collection("benchmarks").updateOne({ _id: benchmark }, { $set: { status: "archived" } });
    await expect(svc.delete(id, actor(creatorId))).resolves.toBeUndefined();
  });

  it("binds a run to a version and treats filled slots as unedited", async () => {
    const svc = service();
    const created = await svc.create(inProject(projectId, "Slots", "Q: {{question}}"), actor(creatorId));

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
