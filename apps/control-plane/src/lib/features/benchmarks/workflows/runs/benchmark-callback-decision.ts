const TERMINAL = new Set(["completed", "failed", "cancelled"]);

export type StatusCallbackDecision = "apply" | "idempotent" | "conflict" | "defer_completed";

/**
 * Completed status is applied by the result callback, which also writes rows.
 * A status post of `completed` must not flip Mongo to completed first, or the
 * next poll returns early without results.
 */
export function statusCallbackDecision(
  current: string,
  incoming: string,
): StatusCallbackDecision {
  if (TERMINAL.has(current)) {
    return current === incoming ? "idempotent" : "conflict";
  }
  if (incoming === "completed") return "defer_completed";
  if (current === "running" && incoming === "queued") return "conflict";
  if (current !== "queued" && current !== "running") return "conflict";
  return "apply";
}
