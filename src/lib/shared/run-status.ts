/** Status of a Quick Compare or Quick Prompt run. Moves forward only: queued → running → one end state. */
export type ExecutionStatus = "queued" | "running" | "completed" | "failed" | "cancelled";
