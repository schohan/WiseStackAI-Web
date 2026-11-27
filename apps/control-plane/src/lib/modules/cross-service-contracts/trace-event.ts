import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Sandbox Runtime → Execution Plane → Control Plane.
 * Mirrors `contracts/trace-event.schema.json` ($id v1).
 *
 * Payload shape varies by event_type. Use parseToolCallPayload /
 * parseToolResultPayload to validate the nested payload after parsing
 * the envelope.
 */
export const TraceEventTypeSchema = z.enum([
  "tool_call",
  "tool_result",
  "agent_message",
  "error",
  "state_update",
]);
export type TraceEventType = z.infer<typeof TraceEventTypeSchema>;

export const TraceEventSchema = z
  .object({
    run_id: z.string().min(1),
    event_type: TraceEventTypeSchema,
    timestamp: z.string().datetime({ offset: true }),
    step_id: z.string().optional(),
    parent_step_id: z.string().optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type TraceEvent = z.infer<typeof TraceEventSchema>;

export function parseTraceEvent(input: unknown): TraceEvent {
  const result = TraceEventSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("TraceEvent", result.error, input);
  }
  return result.data;
}

export function safeParseTraceEvent(input: unknown) {
  return TraceEventSchema.safeParse(input);
}
