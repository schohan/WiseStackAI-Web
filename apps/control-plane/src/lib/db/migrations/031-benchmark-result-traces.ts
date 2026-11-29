import { createHash } from "node:crypto";
import { type Db, type Document, type ObjectId } from "mongodb";
import {
  BENCHMARK_ARTIFACTS_COLLECTION,
  BENCHMARKS_COLLECTION,
  BENCHMARK_RESULTS_COLLECTION,
  BENCHMARK_TRACES_COLLECTION,
} from "../../features/benchmarks/workflows/runs/benchmark.schema.js";
import type { Migration } from "../migration-runner.js";

export const migration031BenchmarkResultTraces: Migration = {
  name: "benchmark-result-traces",
  version: 31,
  async up(db: Db): Promise<void> {
    const results = db.collection<Document>(BENCHMARK_RESULTS_COLLECTION);
    const legacy = await results
      .find({
        $or: [
          { caseId: { $exists: false } },
          { attempt: { $exists: false } },
          { attemptState: { $exists: false } },
        ],
      })
      .toArray();

    if (legacy.length > 0) {
      await results.bulkWrite(
        legacy.map((row) => ({
          updateOne: {
            filter: { _id: row._id },
            update: {
              $set: {
                caseId: typeof row.caseId === "string"
                  ? row.caseId
                  : `legacy-${Number(row.sampleIndex ?? 0)}`,
                caseKind: typeof row.caseKind === "string" ? row.caseKind : "legacy",
                tags: Array.isArray(row.tags) ? row.tags : [],
                caseMetadata:
                  row.caseMetadata && typeof row.caseMetadata === "object"
                    ? row.caseMetadata
                    : {},
                attempt: Number.isInteger(row.attempt)
                  ? row.attempt
                  : Number(row.runIndex ?? 0) + 1,
                attemptState: row.attemptState ?? "succeeded",
                evaluatorEvidence: row.evaluatorEvidence ?? { scores: row.scores ?? {} },
                updatedAt: row.updatedAt ?? row.createdAt ?? new Date(),
              },
            },
          },
        })),
      );
    }

    const duplicates = await results
      .aggregate<{
        _id: {
          organizationId: ObjectId;
          benchmarkId: ObjectId;
          modelId: ObjectId;
          caseId: string;
          attempt: number;
        };
        ids: ObjectId[];
      }>([
        {
          $group: {
            _id: {
              organizationId: "$organizationId",
              benchmarkId: "$benchmarkId",
              modelId: "$modelId",
              caseId: "$caseId",
              attempt: "$attempt",
            },
            ids: { $push: "$_id" },
            count: { $sum: 1 },
          },
        },
        { $match: { count: { $gt: 1 } } },
      ])
      .toArray();
    for (const duplicate of duplicates) {
      await results.deleteMany({ _id: { $in: duplicate.ids.slice(1) } });
    }

    await results.createIndex(
      { organizationId: 1, benchmarkId: 1, modelId: 1, caseId: 1, attempt: 1 },
      { unique: true, name: "benchmarkResult_case_attempt_unique" },
    );
    await results.createIndex(
      { organizationId: 1, benchmarkId: 1, modelId: 1, attemptState: 1, createdAt: -1 },
      { name: "benchmarkResult_run_model_status_created" },
    );
    await results.createIndex(
      { organizationId: 1, benchmarkId: 1, tags: 1, createdAt: -1 },
      { name: "benchmarkResult_run_tags_created" },
    );

    const traces = db.collection(BENCHMARK_TRACES_COLLECTION);
    const legacyTraces = await db
      .collection<Document>(BENCHMARKS_COLLECTION)
      .find({ traceEvents: { $exists: true, $type: "array" } })
      .toArray();
    for (const benchmark of legacyTraces) {
      const events = Array.isArray(benchmark.traceEvents) ? benchmark.traceEvents : [];
      const organizationId = benchmark.organizationId as ObjectId | undefined;
      if (!organizationId || !benchmark._id) continue;
      if (events.length === 0) {
        await db.collection(BENCHMARKS_COLLECTION).updateOne(
          { _id: benchmark._id },
          { $unset: { traceEvents: "" } },
        );
        continue;
      }
      await traces.bulkWrite(
        events.flatMap((event) => {
          if (!event || typeof event !== "object" || Array.isArray(event)) return [];
          const row = event as Record<string, unknown>;
          const timestamp = new Date(typeof row.timestamp === "string" ? row.timestamp : 0);
          if (Number.isNaN(timestamp.getTime()) || typeof row.event_type !== "string") return [];
          const eventKey = createHash("sha256")
            .update(JSON.stringify(row))
            .digest("hex");
          return [{
            updateOne: {
              filter: { organizationId, benchmarkId: benchmark._id, eventKey },
              update: {
                $setOnInsert: {
                  organizationId,
                  benchmarkId: benchmark._id,
                  eventKey,
                  eventType: row.event_type,
                  timestamp,
                  ...(typeof row.step_id === "string" ? { stepId: row.step_id } : {}),
                  ...(typeof row.parent_step_id === "string"
                    ? { parentStepId: row.parent_step_id }
                    : {}),
                  tags: [],
                  metadata: {},
                  ...(row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
                    ? { payload: row.payload }
                    : {}),
                  createdAt: benchmark.updatedAt ?? benchmark.createdAt ?? new Date(),
                },
              },
              upsert: true,
            },
          }];
        }),
        { ordered: false },
      );
      await db.collection(BENCHMARKS_COLLECTION).updateOne(
        { _id: benchmark._id },
        { $unset: { traceEvents: "" } },
      );
    }
    await traces.createIndex(
      { organizationId: 1, benchmarkId: 1, eventKey: 1 },
      { unique: true, name: "benchmarkTrace_callback_unique" },
    );
    await traces.createIndex(
      { organizationId: 1, benchmarkId: 1, timestamp: 1, eventKey: 1 },
      { name: "benchmarkTrace_run_timestamp" },
    );
    await traces.createIndex(
      { organizationId: 1, benchmarkId: 1, modelId: 1, status: 1, timestamp: 1 },
      { name: "benchmarkTrace_run_model_status_timestamp" },
    );
    await traces.createIndex(
      { organizationId: 1, benchmarkId: 1, tags: 1, timestamp: 1 },
      { name: "benchmarkTrace_run_tags_timestamp" },
    );

    const artifacts = db.collection(BENCHMARK_ARTIFACTS_COLLECTION);
    await artifacts.createIndex(
      { organizationId: 1, benchmarkId: 1, artifactKey: 1 },
      { unique: true, name: "benchmarkArtifact_callback_unique" },
    );
    await artifacts.createIndex(
      { organizationId: 1, benchmarkId: 1, traceEventKey: 1, createdAt: -1 },
      { name: "benchmarkArtifact_run_trace_created" },
    );
  },
};
