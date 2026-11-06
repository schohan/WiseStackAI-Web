import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { EvaluationRepository } from "../../../lib/features/evaluations/workflows/runs/evaluation.repository.js";
import {
  EVALUATION_ARTIFACTS_COLLECTION,
  EVALUATION_RESULTS_COLLECTION,
  EVALUATION_TRACES_COLLECTION,
} from "../../../lib/features/evaluations/workflows/runs/evaluation.schema.js";

let db: Db;
let organizationId: ObjectId;
let evaluationId: ObjectId;
let modelId: ObjectId;

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  organizationId = new ObjectId();
  evaluationId = new ObjectId();
  modelId = new ObjectId();
});

describe("evaluation production result persistence", () => {
  it("upserts each case attempt and filters by model, tags, metadata, score, and state", async () => {
    const repo = new EvaluationRepository(db, organizationId);
    const now = new Date();
    const result = {
      organizationId,
      evaluationId,
      modelId,
      caseId: "support-001",
      caseKind: "agent",
      tags: ["support", "regression"],
      caseMetadata: { suite: "release-2026-11" },
      sampleIndex: 0,
      runIndex: 0,
      attempt: 1,
      attemptState: "succeeded" as const,
      evaluatorEvidence: { expected_tool: "lookup_order" },
      input: "Where is my order?",
      expectedOutput: "Order status",
      actualOutput: "Your order is in transit.",
      scores: { task_success_rate: 0.9 },
      metadata: { latencyMs: 10, tokenCount: 20, cost: 0.001 },
      createdAt: now,
      updatedAt: now,
    };

    const createdAt = new Date("2026-11-03T18:00:00.000Z");
    await repo.saveResults([{ ...result, createdAt, updatedAt: createdAt }]);
    await repo.saveResults([
      {
        ...result,
        createdAt: new Date("2026-11-04T18:00:00.000Z"),
        updatedAt: createdAt,
        actualOutput: "Your order ships tomorrow.",
      },
    ]);

    expect(
      await db.collection(EVALUATION_RESULTS_COLLECTION).countDocuments({ organizationId }),
    ).toBe(1);
    const stored = await db
      .collection<{ createdAt: Date; updatedAt: Date }>(EVALUATION_RESULTS_COLLECTION)
      .findOne({ organizationId });
    expect(stored?.createdAt).toEqual(createdAt);
    expect(stored?.updatedAt.getTime()).toBeGreaterThan(createdAt.getTime());
    const page = await repo.getResults(evaluationId, 0, 10, {
      modelId,
      tags: ["support"],
      metadataKey: "suite",
      metadataValue: "release-2026-11",
      scoreMetric: "task_success_rate",
      minScore: 0.8,
      status: "succeeded",
    });
    expect(page.total).toBe(1);
    expect(page.results[0].actualOutput).toBe("Your order ships tomorrow.");
    expect(page.results[0].evaluatorEvidence).toEqual({ expected_tool: "lookup_order" });
  });

  it("persists trace artifacts outside the run and deduplicates callback retries", async () => {
    const repo = new EvaluationRepository(db, organizationId);
    const event = {
      run_id: evaluationId.toString(),
      event_type: "tool_result" as const,
      timestamp: "2026-11-03T18:00:00.000Z",
      step_id: "tool-1",
      payload: {
        model_id: modelId.toString(),
        tags: ["support"],
        metadata: { suite: "release-2026-11" },
        status: "succeeded",
        artifacts: [{ type: "tool_output", name: "order.json", uri: "s3://bucket/order.json" }],
      },
    };

    await repo.saveTraceEvents(evaluationId, [event]);
    await repo.saveTraceEvents(evaluationId, [event]);

    expect(
      await db.collection(EVALUATION_TRACES_COLLECTION).countDocuments({ organizationId }),
    ).toBe(1);
    expect(
      await db.collection(EVALUATION_ARTIFACTS_COLLECTION).countDocuments({ organizationId }),
    ).toBe(1);
    const page = await repo.getTraceEvents(evaluationId, 0, 10, {
      modelId,
      tags: ["support"],
      metadataKey: "suite",
      metadataValue: "release-2026-11",
      status: "succeeded",
      eventType: "tool_result",
    });
    expect(page.total).toBe(1);
    expect(page.traces[0].stepId).toBe("tool-1");
  });
});
