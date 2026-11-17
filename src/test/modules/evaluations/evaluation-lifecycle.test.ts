import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import { EvaluationService } from "../../../lib/features/evaluations/workflows/runs/evaluation.service.js";
import {
  EVALUATIONS_COLLECTION,
  EVALUATION_RESULTS_COLLECTION,
  EvaluationInvalidStateError,
} from "../../../lib/features/evaluations/workflows/runs/evaluation.schema.js";
import { DRIFT_ALERTS_COLLECTION } from "../../../lib/features/drift/workflows/watch/drift.schema.js";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
} from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.js";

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

describe("evaluation archive and delete", () => {
  it("hides an archived evaluation from the active list and restores it", async () => {
    const doc = definition("draft");
    await db.collection(EVALUATIONS_COLLECTION).insertOne(doc);
    const service = new EvaluationService(db, orgId);

    const archived = await service.archiveEvaluation(doc._id, ctx);
    expect(archived.status).toBe("archived");
    expect(archived.statusBeforeArchive).toBe("draft");

    const active = await service.listDefinitionsWithRuns(presetId);
    expect(active).toHaveLength(0);
    const hidden = await service.listDefinitionsWithRuns(presetId, { archived: true });
    expect(hidden.map((row) => row.definition._id.toString())).toEqual([doc._id.toString()]);

    const restored = await service.restoreEvaluation(doc._id, ctx);
    expect(restored.status).toBe("draft");
    expect(restored.statusBeforeArchive).toBeUndefined();
    const visible = await service.listDefinitionsWithRuns(presetId);
    expect(visible).toHaveLength(1);
  });

  it("deletes the definition, its runs, results, and drift alerts", async () => {
    const doc = definition("active");
    const runId = new ObjectId();
    const now = new Date();
    await db.collection(EVALUATIONS_COLLECTION).insertMany([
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
    await db.collection(EVALUATION_RESULTS_COLLECTION).insertOne({
      _id: new ObjectId(),
      organizationId: orgId,
      evaluationId: runId,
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
      evaluationId: doc._id,
      message: "stale",
    });

    const service = new EvaluationService(db, orgId);
    await service.deleteEvaluation(doc._id, ctx);

    expect(await db.collection(EVALUATIONS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(0);
    expect(
      await db.collection(EVALUATION_RESULTS_COLLECTION).countDocuments({ organizationId: orgId }),
    ).toBe(0);
    expect(await db.collection(DRIFT_ALERTS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(0);
  });

  it("discards a draft that has never been run, including its private dataset", async () => {
    const doc = definition("draft");
    const datasetId = new ObjectId();
    await db.collection(EVALUATIONS_COLLECTION).insertOne(doc);
    await db.collection(GOLDEN_DATASETS_COLLECTION).insertOne({
      _id: datasetId,
      organizationId: orgId,
      scope: "evaluation",
      evaluationId: doc._id,
      status: "active",
      name: "Private sample",
    });
    await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).insertOne({
      _id: new ObjectId(),
      organizationId: orgId,
      datasetId,
    });

    const service = new EvaluationService(db, orgId);
    await service.discardDraftEvaluation(doc._id, ctx);

    expect(await db.collection(EVALUATIONS_COLLECTION).countDocuments({ _id: doc._id })).toBe(0);
    expect(await db.collection(GOLDEN_DATASETS_COLLECTION).countDocuments({ _id: datasetId })).toBe(0);
    expect(
      await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).countDocuments({ datasetId }),
    ).toBe(0);
  });

  it("refuses to discard an evaluation that is no longer a draft", async () => {
    const doc = definition("active");
    await db.collection(EVALUATIONS_COLLECTION).insertOne(doc);
    const service = new EvaluationService(db, orgId);
    await expect(service.discardDraftEvaluation(doc._id, ctx)).rejects.toBeInstanceOf(
      EvaluationInvalidStateError,
    );
    expect(await db.collection(EVALUATIONS_COLLECTION).countDocuments({ _id: doc._id })).toBe(1);
  });

  it("refuses to discard a draft that already has a run", async () => {
    const doc = definition("draft");
    const now = new Date();
    await db.collection(EVALUATIONS_COLLECTION).insertMany([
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
    const service = new EvaluationService(db, orgId);
    await expect(service.discardDraftEvaluation(doc._id, ctx)).rejects.toBeInstanceOf(
      EvaluationInvalidStateError,
    );
    expect(await db.collection(EVALUATIONS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(2);
  });

  it("refuses to archive a run", async () => {
    const now = new Date();
    const runId = new ObjectId();
    await db.collection(EVALUATIONS_COLLECTION).insertOne({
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
    const service = new EvaluationService(db, orgId);
    await expect(service.archiveEvaluation(runId, ctx)).rejects.toBeInstanceOf(
      EvaluationInvalidStateError,
    );
  });
});
