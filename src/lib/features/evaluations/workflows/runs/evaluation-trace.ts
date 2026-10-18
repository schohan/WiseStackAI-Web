import { logger } from "../../../../shared/logger";

export type EvaluationTraceContext = {
  orgId?: string;
  evaluationId?: string;
  jobId?: string;
};

/** Structured child logger for evaluation run / sync call chains. */
export function evaluationTrace(
  step: string,
  ctx: EvaluationTraceContext = {},
) {
  return logger.child({
    module: "evaluation",
    step,
    ...ctx,
  });
}
