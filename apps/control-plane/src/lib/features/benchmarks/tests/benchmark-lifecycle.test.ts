import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../../../test/helpers/mongodb.js";
import { BenchmarkService } from "../workflows/runs/benchmark.service.js";
import {
  BENCHMARKS_COLLECTION,
  BENCHMARK_RESULTS_COLLECTION,
  BenchmarkInvalidStateError,
} from "../workflows/runs/benchmark.schema.js";
import { DRIFT_ALERTS_COLLECTION } from "../../drift/workflows/watch/drift.schema.js";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
} from "../../golden-datasets/workflows/datasets/golden-dataset.schema.js";

let db: Db;
let orgId: ObjectId;
let teamId: ObjectId;
let presetId: ObjectId;
const ctx = { headers: new Headers(), actorId: new ObjectId() };

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
  teamId = new ObjectId();
  presetId = new ObjectId();
});

function definition(status: "draft" | "active" = "active") {
  const now = new Date();
  return {
    _id: new ObjectId(),
    organizationId: orgId,
    teamId,
    presetId,
    kind: "definition" as const,
    name: "Support chat",
    status,
    modelIds: [],
    createdBy: ctx.actorId,
    createdAt: now,
    updatedAt: now,
  };
}

describe("benchmark archive and delete", () => {
  it("hides an archived benchmark from the active list and restores it", async () => {
    const doc = definition("draft");
    await db.collection(BENCHMARKS_COLLECTION).insertOne(doc);
    const service = new BenchmarkService(db, orgId);

    const archived = await service.archiveBenchmark(doc._id, ctx);
    expect(archived.status).toBe("archived");
    expect(archived.statusBeforeArchive).toBe("draft");

    const active = await service.listDefinitionsWithRuns(presetId);
    expect(active).toHaveLength(0);
    const hidden = await service.listDefinitionsWithRuns(presetId, { archived: true });
    expect(hidden.map((row) => row.definition._id.toString())).toEqual([doc._id.toString()]);

    const restored = await service.restoreBenchmark(doc._id, ctx);
    expect(restored.status).toBe("draft");
    expect(restored.statusBeforeArchive).toBeUndefined();
    const visible = await service.listDefinitionsWithRuns(presetId);
    expect(visible).toHaveLength(1);
  });

  it("deletes the definition, its runs, results, and drift alerts", async () => {
    const doc = definition("active");
    const runId = new ObjectId();
    const now = new Date();
    await db.collection(BENCHMARKS_COLLECTION).insertMany([
      doc,
      {
        _id: runId,
        organizationId: orgId,
        teamId,
        presetId,
        kind: "run",
        definitionId: doc._id,
        name: doc.name,
        status: "completed",
        modelIds: [],
        createdBy: ctx.actorId,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.collection(BENCHMARK_RESULTS_COLLECTION).insertOne({
      _id: new ObjectId(),
      organizationId: orgId,
      benchmarkId: runId,
      modelId: new ObjectId(),
      sampleIndex: 0,
      runIndex: 0,
      input: "hi",
      expectedOutput: "hello",
      actualOutput: "hello",
      scores: {},
      metadata: { latencyMs: 1, tokenCount: 1, cost: 0 },
    });
    await db.collection(DRIFT_ALERTS_COLLECTION).insertOne({
      _id: new ObjectId(),
      organizationId: orgId,
      benchmarkId: doc._id,
      message: "stale",
    });

    const service = new BenchmarkService(db, orgId);
    await service.deleteBenchmark(doc._id, ctx);

    expect(await db.collection(BENCHMARKS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(0);
    expect(
      await db.collection(BENCHMARK_RESULTS_COLLECTION).countDocuments({ organizationId: orgId }),
    ).toBe(0);
    expect(await db.collection(DRIFT_ALERTS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(0);
  });

  it("discards a draft that has never been run, including its private dataset", async () => {
    const doc = definition("draft");
    const datasetId = new ObjectId();
    await db.collection(BENCHMARKS_COLLECTION).insertOne(doc);
    await db.collection(GOLDEN_DATASETS_COLLECTION).insertOne({
      _id: datasetId,
      organizationId: orgId,
      scope: "benchmark",
      benchmarkId: doc._id,
      status: "active",
      name: "Private sample",
    });
    await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).insertOne({
      _id: new ObjectId(),
      organizationId: orgId,
      datasetId,
    });

    const service = new BenchmarkService(db, orgId);
    await service.discardDraftBenchmark(doc._id, ctx);

    expect(await db.collection(BENCHMARKS_COLLECTION).countDocuments({ _id: doc._id })).toBe(0);
    expect(await db.collection(GOLDEN_DATASETS_COLLECTION).countDocuments({ _id: datasetId })).toBe(0);
    expect(
      await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).countDocuments({ datasetId }),
    ).toBe(0);
  });

  it("refuses to discard a benchmark that is no longer a draft", async () => {
    const doc = definition("active");
    await db.collection(BENCHMARKS_COLLECTION).insertOne(doc);
    const service = new BenchmarkService(db, orgId);
    await expect(service.discardDraftBenchmark(doc._id, ctx)).rejects.toBeInstanceOf(
      BenchmarkInvalidStateError,
    );
    expect(await db.collection(BENCHMARKS_COLLECTION).countDocuments({ _id: doc._id })).toBe(1);
  });

  it("refuses to discard a draft that already has a run", async () => {
    const doc = definition("draft");
    const now = new Date();
    await db.collection(BENCHMARKS_COLLECTION).insertMany([
      doc,
      {
        _id: new ObjectId(),
        organizationId: orgId,
        teamId,
        presetId,
        kind: "run",
        definitionId: doc._id,
        name: doc.name,
        status: "queued",
        modelIds: [],
        createdBy: ctx.actorId,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    const service = new BenchmarkService(db, orgId);
    await expect(service.discardDraftBenchmark(doc._id, ctx)).rejects.toBeInstanceOf(
      BenchmarkInvalidStateError,
    );
    expect(await db.collection(BENCHMARKS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(2);
  });

  it("refuses to archive a run", async () => {
    const now = new Date();
    const runId = new ObjectId();
    await db.collection(BENCHMARKS_COLLECTION).insertOne({
      _id: runId,
      organizationId: orgId,
      teamId,
      presetId,
      kind: "run",
      definitionId: new ObjectId(),
      name: "Run",
      status: "completed",
      modelIds: [],
      createdBy: ctx.actorId,
      createdAt: now,
      updatedAt: now,
    });
    const service = new BenchmarkService(db, orgId);
    await expect(service.archiveBenchmark(runId, ctx)).rejects.toBeInstanceOf(
      BenchmarkInvalidStateError,
    );
  });
});
