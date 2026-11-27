import { logger } from "./logger";

export type WorkflowName = "evaluation" | "synthesis" | "model_matcher";

export type WorkflowFields = {
  step: string;
  orgId?: string;
  userId?: string;
  jobId?: string;
  evaluationId?: string;
};

/** Child logger for one step of a user workflow. Ids are the support search keys. */
export function workflowLog(workflow: WorkflowName, fields: WorkflowFields) {
  return logger.child({
    service: "control-plane",
    workflow,
    ...fields,
  });
}

/** Error fields safe to store. Messages are truncated and request bodies are omitted. */
export function workflowErrorFields(err: unknown): {
  errorName: string;
  errorMessage: string;
  statusCode?: number;
} {
  if (err instanceof Error) {
    const statusCode =
      "statusCode" in err && typeof err.statusCode === "number" ? err.statusCode : undefined;
    return {
      errorName: err.name,
      errorMessage: err.message.slice(0, 500),
      ...(statusCode !== undefined ? { statusCode } : {}),
    };
  }
  return { errorName: "Error", errorMessage: String(err).slice(0, 500) };
}
