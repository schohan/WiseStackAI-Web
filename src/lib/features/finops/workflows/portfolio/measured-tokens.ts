import type { Db, ObjectId } from "mongodb";
import {
  BENCHMARK_RESULTS_COLLECTION,
  BENCHMARKS_COLLECTION,
  type BenchmarkDocument,
  type BenchmarkResultDocument,
} from "../../../benchmarks/workflows/runs/benchmark.schema";
import {
  QUICK_COMPARES_COLLECTION,
  type QuickCompareDocument,
} from "../../../quick-compare/workflows/quick-compare/quick-compare.schema";

/** Average tokens per request in a project's own runs, offered as a starting point for its workload plan. */
export interface MeasuredTokens {
  inputTokensPerRequest: number;
  outputTokensPerRequest: number;
  /** Answers averaged, and the runs they came from. */
  answers: number;
  runs: number;
  source: "benchmark" | "comparison";
  /** True when only the approved models' answers were averaged. */
  approvedOnly: boolean;
}

/** Older runs may use prompts the project has moved on from. */
const RECENT_RUNS = 10;

/**
 * The mean, not the median: a month's bill is the mean times the number of requests. Only runs that
 * called a provider count, because a sample run's token counts are made up. Benchmark runs come
 * first (they use the project's test cases), then comparisons.
 */
export async function measureTokens(db: Db, orgId: ObjectId, projectId: ObjectId): Promise<MeasuredTokens | null> {
  return (await fromBenchmarks(db, orgId, projectId)) ?? (await fromComparisons(db, orgId, projectId));
}

async function fromBenchmarks(db: Db, orgId: ObjectId, projectId: ObjectId): Promise<MeasuredTokens | null> {
  const benchmarks = db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);
  const [runs, approved] = await Promise.all([
    benchmarks
      .find({
        organizationId: orgId,
        projectId,
        status: "completed",
        "modelSnapshots.0": { $exists: true },
        "modelSnapshots.runner": { $ne: "mock" },
      })
      .sort({ createdAt: -1 })
      .limit(RECENT_RUNS)
      .project<{ _id: ObjectId }>({ _id: 1 })
      .toArray(),
    benchmarks.distinct("approvedModel.modelId", {
      organizationId: orgId,
      projectId,
      status: { $ne: "archived" },
      approvedModel: { $exists: true },
      "approvedModel.supersededAt": { $exists: false },
    }),
  ]);
  if (runs.length === 0) return null;
  const perModelRun = await db
    .collection<BenchmarkResultDocument>(BENCHMARK_RESULTS_COLLECTION)
    .aggregate<{ _id: { model: ObjectId; run: ObjectId }; input: number; output: number; answers: number }>([
      {
        $match: {
          organizationId: orgId,
          benchmarkId: { $in: runs.map((run) => run._id) },
          attemptState: "succeeded",
          "metadata.promptTokens": { $gt: 0 },
          "metadata.completionTokens": { $gt: 0 },
        },
      },
      {
        $group: {
          _id: { model: "$modelId", run: "$benchmarkId" },
          input: { $sum: "$metadata.promptTokens" },
          output: { $sum: "$metadata.completionTokens" },
          answers: { $sum: 1 },
        },
      },
    ])
    .toArray();
  // Answer length differs a lot between models, so the approved ones say most about production.
  const approvedIds = new Set(approved.map(String));
  const ofApproved = perModelRun.filter((row) => approvedIds.has(String(row._id.model)));
  const rows = ofApproved.length > 0 ? ofApproved : perModelRun;
  return average(
    rows.map((row) => ({ ...row, run: String(row._id.run) })),
    { source: "benchmark", approvedOnly: ofApproved.length > 0 },
  );
}

async function fromComparisons(db: Db, orgId: ObjectId, projectId: ObjectId): Promise<MeasuredTokens | null> {
  const comparisons = await db
    .collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION)
    .find({ organizationId: orgId, projectId, status: "completed", runner: "live" })
    .sort({ createdAt: -1 })
    .limit(RECENT_RUNS)
    .project<Pick<QuickCompareDocument, "_id" | "outputs">>({ outputs: 1 })
    .toArray();
  const rows = comparisons.flatMap((comparison) =>
    (comparison.outputs ?? []).flatMap((output) =>
      !output.error && output.inputTokenCount && output.outputTokenCount
        ? [{ run: String(comparison._id), input: output.inputTokenCount, output: output.outputTokenCount, answers: 1 }]
        : [],
    ),
  );
  return average(rows, { source: "comparison", approvedOnly: false });
}

function average(
  rows: Array<{ run: string; input: number; output: number; answers: number }>,
  origin: Pick<MeasuredTokens, "source" | "approvedOnly">,
): MeasuredTokens | null {
  const total = (key: "input" | "output" | "answers") => rows.reduce((sum, row) => sum + row[key], 0);
  const answers = total("answers");
  if (answers === 0) return null;
  return {
    inputTokensPerRequest: Math.round(total("input") / answers),
    outputTokensPerRequest: Math.round(total("output") / answers),
    answers,
    runs: new Set(rows.map((row) => row.run)).size,
    ...origin,
  };
}
