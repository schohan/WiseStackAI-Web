import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Nested in TraceEvent.payload when event_type === "tool_result".
 * Mirrors `contracts/tool-result-payload.schema.json` ($id v1).
 */
export const ToolResultPayloadSchema = z
  .object({
    tool_name: z.string().min(1),
    result: z.record(z.string(), z.unknown()),
    success: z.boolean().optional(),
    duration_ms: z.number().min(0).optional(),
    call_id: z.string().optional(),
  })
  .strict();

export type ToolResultPayload = z.infer<typeof ToolResultPayloadSchema>;

export function parseToolResultPayload(input: unknown): ToolResultPayload {
  const result = ToolResultPayloadSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("ToolResultPayload", result.error, input);
  }
  return result.data;
}

export function safeParseToolResultPayload(input: unknown) {
  return ToolResultPayloadSchema.safeParse(input);
}
