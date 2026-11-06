import { workflowLog, type WorkflowFields } from "../../../../shared/workflow-log";

export type EvaluationTraceContext = Omit<WorkflowFields, "step">;

/** Structured child logger for evaluation run / sync call chains. */
export function evaluationTrace(step: string, ctx: EvaluationTraceContext = {}) {
  return workflowLog("evaluation", { step, ...ctx });
}
