import type { BenchmarkDocument } from "./benchmark.schema";
import { workflowLog, type WorkflowFields } from "../../../../shared/workflow-log";

export type BenchmarkTraceContext = Omit<WorkflowFields, "step">;

/** Structured child logger for benchmark run / sync call chains. */
export function benchmarkTrace(step: string, ctx: BenchmarkTraceContext = {}) {
  return workflowLog("benchmark", { step, ...ctx });
}

/**
 * The ids a log line gives for a benchmark document. Runs are stored beside the benchmarks they belong
 * to, so a run's own id is its `runId`. `jobId` is left to the logger, which knows the queue job.
 */
export function benchmarkLogIds({ _id, definitionId }: Pick<BenchmarkDocument, "_id" | "definitionId">) {
  return definitionId
    ? { benchmarkId: definitionId.toString(), runId: _id.toString() }
    : { benchmarkId: _id.toString() };
}
