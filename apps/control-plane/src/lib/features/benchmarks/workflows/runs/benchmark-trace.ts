import { workflowLog, type WorkflowFields } from "../../../../shared/workflow-log";

export type BenchmarkTraceContext = Omit<WorkflowFields, "step">;

/** Structured child logger for benchmark run / sync call chains. */
export function benchmarkTrace(step: string, ctx: BenchmarkTraceContext = {}) {
  return workflowLog("benchmark", { step, ...ctx });
}
