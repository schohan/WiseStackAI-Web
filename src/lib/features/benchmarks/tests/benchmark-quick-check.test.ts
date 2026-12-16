import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../../test/helpers/mongodb";
import { GoldenDatasetService } from "../../golden-datasets/workflows/datasets/golden-dataset.service";
import { BenchmarkService } from "../workflows/runs/benchmark.service";
import { BenchmarkInvalidStateError } from "../workflows/runs/benchmark.schema";
import { ProjectService } from "../../../modules/projects/project.service";
import { BenchmarkScenarioNotFoundError } from "../../../modules/benchmark-scenarios/benchmark-scenario.schema";
import { ModelsOutsideOrgAccessError } from "../../../modules/model-access/model-access";

const testCase = (index: number) => ({
  id: `c${index}`,
  kind: "text_generation" as const,
  input: { prompt: `Summarise ticket ${index}` },
  expected: { type: "contains" as const, value: "refund" },
  environment: {},
  metadata: {},
  tags: [],
});

describe("Quick check and project scenarios", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const teamId = new ObjectId();
  const ctx = { actorId: new ObjectId(), headers: new Headers() };
  const projectId = new ObjectId();

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("quick-check"));
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await db.dropDatabase();
    await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", plan: "enterprise", settings: {} });
    await db.collection("projects").insertOne({
      _id: projectId,
      organizationId: orgId,
      teamId: null,
      name: "Support bot",
      requirements: { taskType: "general" },
      visibility: "org",
      createdBy: ctx.actorId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  async function benchmarkOn30Cases(config: Record<string, unknown>) {
    const dataset = await new GoldenDatasetService(db, orgId).createDataset(
      { projectId: projectId.toString(), name: `Tickets ${new ObjectId()}`, format: "json" },
      Array.from({ length: 30 }, (_, index) => testCase(index)),
      ctx,
    );
    const benchmarkId = new ObjectId();
    await db.collection("benchmarks").insertOne({
      _id: benchmarkId,
      organizationId: orgId,
      teamId,
      name: "Tickets run",
      status: "queued",
      datasetId: dataset._id,
      datasetVersion: 1,
      modelIds: [new ObjectId(), new ObjectId()],
      config: { metrics: ["exact_match"], runsPerSample: 1, ...config },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return benchmarkId;
  }

  it("estimates and counts only the first 20 cases for a quick check", async () => {
    const service = new BenchmarkService(db, orgId);
    const full = await service.getEstimatedCreditCost(await benchmarkOn30Cases({}));
    const quick = await service.getEstimatedCreditCost(await benchmarkOn30Cases({ caseLimit: 20 }));
    expect(full.sampleCount).toBe(30);
    expect(quick.sampleCount).toBe(20);
    expect(quick.estimatedCredits).toBeLessThan(full.estimatedCredits);
    expect(quick.estimatedCredits).toBe(BenchmarkService.estimateCreditCost(2, 20, { runsPerSample: 1, metrics: ["exact_match"] }));
  });

  it("refuses candidates and judges from a creator the org has blocked", async () => {
    const staged = (name: string) => ({ _id: new ObjectId(), name, status: "active", createdAt: new Date(), updatedAt: new Date() });
    const [claude, deepseek] = [staged("Claude"), staged("DeepSeek R1")];
    await db.collection("stagedModels").insertMany([claude, deepseek]);
    await db.collection("inferenceModels").insertMany(
      [
        { id: "anthropic/claude", name: "Claude", stagedModelId: claude._id.toString() },
        { id: "deepseek/deepseek-r1", name: "DeepSeek R1", stagedModelId: deepseek._id.toString() },
      ].map((doc) => ({ ...doc, _id: new ObjectId(), status: "active", capabilities: ["Chat"], context_length: 128_000 })),
    );
    await db.collection("organizations").updateOne(
      { _id: orgId },
      { $set: { "settings.modelAccess": { creators: { mode: "deny", ids: ["deepseek"] }, hosts: { mode: "deny", ids: [] } } } },
    );
    const benchmarks = new BenchmarkService(db, orgId);
    const draft = (modelIds: string[]) =>
      benchmarks.createBenchmark(
        { teamId: teamId.toString(), name: `Draft ${new ObjectId()}`, projectId: projectId.toString(), draft: true, modelIds, scenarioId: "DOC_QA" },
        ctx,
      );
    await expect(draft([claude._id.toString(), deepseek._id.toString()])).rejects.toThrow(
      "DeepSeek R1 (creator not allowed) isn't allowed",
    );
    const ok = await draft([claude._id.toString()]);
    await expect(benchmarks.updateBenchmark(ok._id, { shortlistedModelIds: [deepseek._id.toString()] }, ctx)).rejects.toBeInstanceOf(
      ModelsOutsideOrgAccessError,
    );

    const dataset = await new GoldenDatasetService(db, orgId).createDataset(
      { projectId: projectId.toString(), name: "Tickets", format: "json" },
      [testCase(1)],
      ctx,
    );
    await expect(
      benchmarks.createBenchmark(
        {
          teamId: teamId.toString(),
          name: "Judged",
          projectId: projectId.toString(),
          datasetId: dataset._id.toString(),
          datasetVersion: 1,
          modelIds: [claude._id.toString()],
          config: { metrics: ["exact_match"], runsPerSample: 1, judge: { modelId: deepseek._id.toString() } },
        },
        ctx,
      ),
    ).rejects.toBeInstanceOf(ModelsOutsideOrgAccessError);
  });

  it("keeps the scenario each benchmark draft was given and refuses unknown ones", async () => {
    const project = await new ProjectService(db, orgId).createProject(
      { teamId: teamId.toString(), name: "Doc answers" },
      ctx,
    );
    const benchmarks = new BenchmarkService(db, orgId);
    const draft = (scenarioId?: string) =>
      benchmarks.createBenchmark(
        { teamId: teamId.toString(), name: `Draft ${new ObjectId()}`, projectId: project._id.toString(), draft: true, modelIds: [], scenarioId },
        ctx,
      );
    expect((await draft("DOC_QA")).scenarioId).toBe("DOC_QA");
    expect((await draft("PII_DETECTION")).scenarioId).toBe("PII_DETECTION");
    await expect(draft("NOPE")).rejects.toBeInstanceOf(BenchmarkScenarioNotFoundError);

    const changed = await benchmarks.updateBenchmark((await draft("DOC_QA"))._id, { scenarioId: "PII_DETECTION" }, ctx);
    expect(changed.scenarioId).toBe("PII_DETECTION");
    await expect(benchmarks.updateBenchmark(changed._id, { scenarioId: "NOPE" }, ctx)).rejects.toBeInstanceOf(
      BenchmarkScenarioNotFoundError,
    );
    await db.collection("benchmarks").updateOne({ _id: changed._id }, { $set: { status: "active" } });
    await expect(benchmarks.updateBenchmark(changed._id, { scenarioId: "DOC_QA" }, ctx)).rejects.toBeInstanceOf(
      BenchmarkInvalidStateError,
    );
  });
});
