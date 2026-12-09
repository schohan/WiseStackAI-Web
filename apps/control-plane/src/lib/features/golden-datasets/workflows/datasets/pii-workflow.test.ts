import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";

const submitJob = vi.fn(async () => ({ scenario: "mock" }));
vi.mock("../../../../config", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../../config")>();
  return { ...original, features: { ...original.features, goldenSynthesis: true } };
});
vi.mock("../../../../modules/synthesis-backend-client/synthesis-backend.client", async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  return { ...original, SynthesisBackendClient: class { submitJob = submitJob; } };
});
vi.mock("../../../../modules/platform-models/platform-models", () => ({
  resolvePlatformModel: async () => ({ inferenceId: "openai/gpt-x", displayName: "GPT X", providerSlug: "openai" }),
}));

const { GoldenDatasetService } = await import("./golden-dataset.service");
const { savePiiPolicy } = await import("./pii-policy");
const { BenchmarkService } = await import("../../../benchmarks/workflows/runs/benchmark.service");
const { GoldenSynthesisService } = await import("../../../golden-synthesis/workflows/synthesis/golden-synthesis.service");

const PII_CASE = {
  id: "c1",
  kind: "text_generation" as const,
  input: { prompt: "Customer: Maria Lopez wrote from maria@acme.test about card 4111 1111 1111 1111" },
  expected: { type: "contains" as const, value: "refund" },
  environment: {},
  metadata: {},
  tags: [],
};
const CLEAN_CASE = { ...PII_CASE, id: "c2", input: { prompt: "Summarise the refund policy" } };

describe("PII scanning of datasets", () => {
  let server: MongoMemoryServer;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const ctx = { actorId: new ObjectId(), headers: new Headers() };
  const projectId = new ObjectId();

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db("pii-workflow");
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

  async function create(samples = [PII_CASE, CLEAN_CASE]) {
    return new GoldenDatasetService(db, orgId).createDataset(
      { projectId: projectId.toString(), name: `Support ${new ObjectId()}`, format: "json" },
      samples,
      ctx,
    );
  }

  const version = async (datasetId: ObjectId, n: number) =>
    db.collection("goldenDatasetVersions").findOne({ datasetId, version: n });

  it("scans each new version, keeps no matched text, and mirrors the status on the version list", async () => {
    const dataset = await create();
    expect(dataset.versions[0].piiStatus).toBe("findings");
    const stored = await version(dataset._id, 1);
    expect(stored?.metadata.piiScan).toMatchObject({
      status: "findings",
      totals: { email: 1, card: 1, name: 1 },
      casesAffected: 1,
    });
    expect(JSON.stringify(stored?.metadata.piiScan)).not.toMatch(/maria|4111|Lopez/i);
    expect((await create([CLEAN_CASE])).versions[0].piiStatus).toBe("clean");
  });

  it("masks into a new version and leaves the original as it was", async () => {
    const service = new GoldenDatasetService(db, orgId);
    const dataset = await create();
    const masked = await service.maskPii(dataset._id, ctx);
    expect(masked.currentVersion).toBe(2);
    expect(masked.versions[1].piiStatus).toBe("masked");
    const v2 = await version(dataset._id, 2);
    expect(v2?.samples[0].input.prompt).toBe("Customer: [NAME] wrote from [EMAIL] about card [CARD]");
    expect(v2?.metadata.piiScan).toMatchObject({ status: "masked", derivedFrom: { version: 1, action: "mask" } });
    expect((await version(dataset._id, 1))?.samples[0].input.prompt).toContain("maria@acme.test");
    await expect(service.maskPii(dataset._id, ctx)).rejects.toThrow(/no personal data/);
    expect(await db.collection("auditLogs").countDocuments({ action: "dataset.pii_mask" })).toBe(1);
  });

  it("removes affected cases into a new version, but never empties the dataset", async () => {
    const service = new GoldenDatasetService(db, orgId);
    const dataset = await create();
    const cleaned = await service.excludePiiCases(dataset._id, ctx);
    const v2 = await version(dataset._id, 2);
    expect(v2?.samples.map((s: { id: string }) => s.id)).toEqual(["c2"]);
    expect(cleaned.versions[1].piiStatus).toBe("clean");
    expect(v2?.metadata.piiScan.derivedFrom).toEqual({ version: 1, action: "exclude" });
    const onlyPii = await create([PII_CASE]);
    await expect(service.excludePiiCases(onlyPii._id, ctx)).rejects.toThrow(/leave the dataset empty/);
  });

  it("acknowledges with a reason, and a later edit only reopens it if something new appears", async () => {
    const service = new GoldenDatasetService(db, orgId);
    const dataset = await create();
    await expect(service.acknowledgePii(dataset._id, "fine", ctx)).rejects.toThrow(/at least 20/);
    const scan = await service.acknowledgePii(dataset._id, "Synthetic people invented for this test set.", ctx);
    expect(scan.status).toBe("acknowledged");
    expect((await db.collection("goldenDatasets").findOne({ _id: dataset._id }))?.versions[0].piiStatus).toBe("acknowledged");

    await service.labelCase(dataset._id, "c2", "Nothing personal", ctx);
    expect((await version(dataset._id, 1))?.metadata.piiScan.status).toBe("acknowledged");
    await service.labelCase(dataset._id, "c2", "Escalate to ops@acme.test", ctx);
    expect((await version(dataset._id, 1))?.metadata.piiScan).toMatchObject({ status: "findings", totals: { email: 2 } });
    expect(await db.collection("auditLogs").countDocuments({ action: "dataset.pii_acknowledge" })).toBe(1);
  });

  it("scans versions stored before scanning existed the first time they're asked about", async () => {
    const dataset = await create();
    await db.collection("goldenDatasetVersions").updateOne({ datasetId: dataset._id }, { $unset: { "metadata.piiScan": "" } });
    const { scan } = await new GoldenDatasetService(db, orgId).currentPiiScan(dataset._id);
    expect(scan.status).toBe("findings");
    expect((await version(dataset._id, 1))?.metadata.piiScan.status).toBe("findings");
  });

  it("refuses a benchmark run on open findings when the org requires a clean scan, before credits", async () => {
    const dataset = await create();
    const benchmarkId = new ObjectId();
    await db.collection("benchmarks").insertOne({
      _id: benchmarkId,
      organizationId: orgId,
      teamId: new ObjectId(),
      name: "Support run",
      status: "queued",
      datasetId: dataset._id,
      datasetVersion: 1,
      modelIds: [new ObjectId()],
      config: { metrics: ["exact_match"], runsPerSample: 1 },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await savePiiPolicy(db, orgId, { requireCleanScan: true });
    await expect(new BenchmarkService(db, orgId).runBenchmark(benchmarkId, ctx)).rejects.toThrow(
      /holds personal data \(Email addresses \(1\), Payment card numbers \(1\), Labelled personal names \(1\)\).*requires a clean scan/,
    );
    expect(await db.collection("creditTransactions").countDocuments({})).toBe(0);

    // Acknowledged findings no longer block: the run gets past the PII gate.
    await new GoldenDatasetService(db, orgId).acknowledgePii(dataset._id, "Synthetic people invented for this test set.", ctx);
    await expect(new BenchmarkService(db, orgId).runBenchmark(benchmarkId, ctx)).rejects.not.toThrow(/personal data/);
  });

  it("warns about personal data in pasted synthesis contexts, or refuses it under the policy", async () => {
    await db.collection("billingAccounts").insertOne({ organizationId: orgId, creditBalance: 100 });
    const service = new GoldenSynthesisService(db, orgId);
    const input = {
      mode: "from_contexts" as const,
      provider: "deepeval" as const,
      name: "Generated",
      scope: "org" as const,
      contexts: [["Refunds go to billing@acme.test within 5 days"]],
    };
    const job = await service.createJob(input as never, ctx);
    expect(job.contextPii).toEqual({ email: 1 });
    expect(submitJob).toHaveBeenCalledTimes(1);

    await savePiiPolicy(db, orgId, { requireCleanScan: true });
    await expect(service.createJob(input as never, ctx)).rejects.toThrow(/pasted text holds personal data \(Email addresses \(1\)\)/);
    expect(submitJob).toHaveBeenCalledTimes(1);
  });
});
