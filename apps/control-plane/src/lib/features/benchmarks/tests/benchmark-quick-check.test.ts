import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { GoldenDatasetService } from "../../golden-datasets/workflows/datasets/golden-dataset.service";
import { BenchmarkService } from "../workflows/runs/benchmark.service";
import { ProjectService } from "../../../modules/projects/project.service";
import { BenchmarkScenarioNotFoundError } from "../../../modules/benchmark-scenarios/benchmark-scenario.schema";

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
  let server: MongoMemoryServer;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const teamId = new ObjectId();
  const ctx = { actorId: new ObjectId(), headers: new Headers() };
  const projectId = new ObjectId();

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db("quick-check");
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

  it("stores a project's scenario, changes and clears it, and refuses unknown ones", async () => {
    const projects = new ProjectService(db, orgId);
    const project = await projects.createProject(
      { teamId: teamId.toString(), name: "Doc answers", scenarioId: "DOC_QA" },
      ctx,
    );
    expect(project.scenarioId).toBe("DOC_QA");

    const changed = await projects.updateProject(project._id, { scenarioId: "PII_DETECTION" }, ctx);
    expect(changed.scenarioId).toBe("PII_DETECTION");

    const cleared = await projects.updateProject(project._id, { scenarioId: null }, ctx);
    expect(cleared.scenarioId).toBeUndefined();

    await expect(
      projects.createProject({ teamId: teamId.toString(), name: "Other", scenarioId: "NOPE" }, ctx),
    ).rejects.toBeInstanceOf(BenchmarkScenarioNotFoundError);
    await expect(projects.updateProject(project._id, { scenarioId: "NOPE" }, ctx)).rejects.toBeInstanceOf(
      BenchmarkScenarioNotFoundError,
    );
  });

  it("gives a new benchmark draft its project's scenario unless one is given", async () => {
    const project = await new ProjectService(db, orgId).createProject(
      { teamId: teamId.toString(), name: "Doc answers", scenarioId: "DOC_QA" },
      ctx,
    );
    const benchmarks = new BenchmarkService(db, orgId);
    const draft = (scenarioId?: string) =>
      benchmarks.createBenchmark(
        { teamId: teamId.toString(), name: `Draft ${new ObjectId()}`, projectId: project._id.toString(), draft: true, modelIds: [], scenarioId },
        ctx,
      );
    expect((await draft()).scenarioId).toBe("DOC_QA");
    expect((await draft("PII_DETECTION")).scenarioId).toBe("PII_DETECTION");
  });
});
