import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../../../test/helpers/mongodb";
import { BenchmarkService } from "./benchmark.service";
import { BenchmarkPromptChoiceError, readPromptChoice, samePromptChoice } from "./prompt-choice";
import type { BenchmarkDocument, BenchmarkPromptChoice } from "./benchmark.schema";
import { migration041BenchmarkPromptChoice } from "../../../../db/migrations/041-benchmark-prompt-choice";

describe("readPromptChoice", () => {
  const id = new ObjectId().toString();

  it("reads absent, none and a version", () => {
    expect(readPromptChoice(undefined)).toBeUndefined();
    expect(readPromptChoice(null)).toBeNull();
    expect(readPromptChoice({ templateId: id, version: 2 })).toEqual({ templateId: id, version: 2 });
  });

  it("refuses anything else", () => {
    for (const raw of ["x", [], { templateId: "nope", version: 1 }, { templateId: id, version: 0 }, { templateId: id, version: 1.5 }, { templateId: id }]) {
      expect(readPromptChoice(raw)).toBe("invalid");
    }
  });

  it("compares choices, treating null and undefined as none", () => {
    expect(samePromptChoice(null, undefined)).toBe(true);
    expect(samePromptChoice({ templateId: id, version: 1 }, { templateId: id, version: 1 })).toBe(true);
    expect(samePromptChoice({ templateId: id, version: 1 }, { templateId: id, version: 2 })).toBe(false);
    expect(samePromptChoice({ templateId: id, version: 1 }, null)).toBe(false);
  });
});

describe("benchmark prompt choice", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const teamId = new ObjectId();
  const projectId = new ObjectId();
  const otherProjectId = new ObjectId();
  const actorId = new ObjectId();
  const ctx = { actorId, headers: new Headers() };
  /** Two versions, pinned at v1 as the project default. */
  const answerPrompt = new ObjectId();
  const tonePrompt = new ObjectId();
  const foreignPrompt = new ObjectId();

  function promptDoc(_id: ObjectId, project: ObjectId, name: string, bodies: string[]) {
    const now = new Date();
    return {
      _id,
      organizationId: orgId,
      projectId: project,
      name,
      body: bodies[bodies.length - 1],
      version: bodies.length,
      versions: bodies.map((body, index) => ({ version: index + 1, body, createdBy: actorId, createdAt: now })),
      description: null,
      createdBy: actorId,
      createdAt: now,
      updatedAt: now,
    };
  }

  const choice = (templateId: ObjectId, version: number): BenchmarkPromptChoice => ({ templateId: templateId.toString(), version });
  const service = () => new BenchmarkService(db, orgId);
  const draft = (input: { promptChoice?: BenchmarkPromptChoice | null; project?: ObjectId } = {}) =>
    service().createBenchmark(
      { teamId: teamId.toString(), projectId: (input.project ?? projectId).toString(), name: "Support QA", draft: true, promptChoice: input.promptChoice },
      ctx,
    );
  const snapshotOf = (source: BenchmarkDocument, trigger?: BenchmarkDocument["runTrigger"]) =>
    (service() as unknown as {
      resolvePromptSnapshot(source: BenchmarkDocument, trigger: BenchmarkDocument["runTrigger"]): Promise<unknown>;
    }).resolvePromptSnapshot(source, trigger);

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("benchmark-prompt-choice"));
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await db.dropDatabase();
    const now = new Date();
    await db.collection("projects").insertMany([
      {
        _id: projectId,
        organizationId: orgId,
        teamId,
        name: "Support bot",
        pinnedPrompt: { templateId: answerPrompt, version: 1, pinnedAt: now, pinnedBy: actorId },
        createdAt: now,
        updatedAt: now,
      },
      { _id: otherProjectId, organizationId: orgId, teamId, name: "Other", createdAt: now, updatedAt: now },
    ]);
    await db.collection("promptTemplates").insertMany([
      promptDoc(answerPrompt, projectId, "Answer", ["Answer: {{input}}", "Answer briefly: {{input}}"]),
      promptDoc(tonePrompt, projectId, "Tone", ["Be kind."]),
      promptDoc(foreignPrompt, otherProjectId, "Foreign", ["Elsewhere."]),
    ]);
  });

  it("starts a new benchmark from the project default, or the prompt it asks for", async () => {
    expect((await draft()).promptChoice).toEqual(choice(answerPrompt, 1));
    expect((await draft({ promptChoice: choice(tonePrompt, 1) })).promptChoice).toEqual(choice(tonePrompt, 1));
    expect((await draft({ promptChoice: null })).promptChoice).toBeNull();
    expect((await draft({ project: otherProjectId })).promptChoice).toBeNull();
  });

  it("refuses another project's prompt and versions that don't exist", async () => {
    await expect(draft({ promptChoice: choice(foreignPrompt, 1) })).rejects.toBeInstanceOf(BenchmarkPromptChoiceError);
    await expect(draft({ promptChoice: choice(answerPrompt, 9) })).rejects.toBeInstanceOf(BenchmarkPromptChoiceError);
    const benchmark = await draft();
    await expect(
      service().updateBenchmark(benchmark._id, { promptChoice: choice(foreignPrompt, 1) }, ctx),
    ).rejects.toBeInstanceOf(BenchmarkPromptChoiceError);
  });

  it("keeps each benchmark's prompt when the project default changes", async () => {
    const first = await draft();
    const second = await draft({ promptChoice: choice(tonePrompt, 1) });
    await db.collection("projects").updateOne({ _id: projectId }, { $set: { "pinnedPrompt.version": 2 } });

    const reload = (id: ObjectId) => db.collection<BenchmarkDocument>("benchmarks").findOne({ _id: id });
    expect((await reload(first._id))?.promptChoice).toEqual(choice(answerPrompt, 1));
    expect((await reload(second._id))?.promptChoice).toEqual(choice(tonePrompt, 1));
    expect(await snapshotOf((await reload(first._id))!)).toMatchObject({ version: 1, body: "Answer: {{input}}" });

    const moved = await service().updateBenchmark(first._id, { promptChoice: choice(answerPrompt, 2) }, ctx);
    expect(await snapshotOf(moved)).toMatchObject({ version: 2, body: "Answer briefly: {{input}}" });
  });

  it("sends the approved version on drift re-runs, the chosen one otherwise, and none without a choice", async () => {
    const benchmark = await service().updateBenchmark((await draft())._id, { promptChoice: choice(answerPrompt, 2) }, ctx);
    const approved = {
      ...benchmark,
      approvedModel: { prompt: choice(answerPrompt, 1) },
    } as unknown as BenchmarkDocument;
    expect(await snapshotOf(approved, "drift")).toMatchObject({ version: 1 });
    expect(await snapshotOf(approved, "manual_rerun")).toMatchObject({ version: 2 });
    expect(await snapshotOf({ ...benchmark, promptChoice: null })).toBeNull();
    // The project default is not a fallback.
    expect(await snapshotOf({ ...benchmark, promptChoice: undefined })).toBeNull();

    await db.collection("promptTemplates").deleteOne({ _id: answerPrompt });
    await expect(snapshotOf(benchmark)).rejects.toThrow(/prompt was deleted/);
    await expect(snapshotOf(approved, "drift")).rejects.toThrow(/approved on was deleted/);
  });

  it("migration 041 gives existing benchmarks the project's pin, leaving runs, archived and chosen ones alone", async () => {
    const base = { organizationId: orgId, teamId, projectId, name: "Old", createdBy: actorId, createdAt: new Date(), updatedAt: new Date() };
    const ids = { plain: new ObjectId(), archived: new ObjectId(), run: new ObjectId(), chosen: new ObjectId(), other: new ObjectId() };
    await db.collection("benchmarks").insertMany([
      { ...base, _id: ids.plain, status: "active" },
      { ...base, _id: ids.archived, kind: "definition", status: "archived" },
      { ...base, _id: ids.run, kind: "run", status: "completed" },
      { ...base, _id: ids.chosen, kind: "definition", status: "active", promptChoice: null },
      { ...base, _id: ids.other, projectId: otherProjectId, kind: "definition", status: "active" },
    ]);

    await migration041BenchmarkPromptChoice.up(db);

    const choices = Object.fromEntries(
      await Promise.all(
        Object.entries(ids).map(async ([key, _id]) => [key, (await db.collection("benchmarks").findOne({ _id }))?.promptChoice]),
      ),
    );
    expect(choices).toEqual({ plain: choice(answerPrompt, 1), archived: undefined, run: undefined, chosen: null, other: undefined });
  });
});
