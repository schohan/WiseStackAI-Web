import { logger } from "./logger";

export type WorkflowName = "benchmark" | "synthesis" | "quick_compare" | "drift_prompt_check";

export type WorkflowFields = {
  step: string;
  orgId?: string;
  userId?: string;
  jobId?: string;
  benchmarkId?: string;
  /** One run of a benchmark. */
  runId?: string;
};

/** Child logger for one step of a user workflow. Ids are the support search keys. */
export function workflowLog(workflow: WorkflowName, fields: WorkflowFields) {
  // `service` comes from the base logger; adding it here writes the key twice.
  return logger.child({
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
