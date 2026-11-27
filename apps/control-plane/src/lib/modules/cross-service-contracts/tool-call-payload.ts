import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Nested in TraceEvent.payload when event_type === "tool_call".
 * Mirrors `contracts/tool-call-payload.schema.json` ($id v1).
 */
export const ToolCallPayloadSchema = z
  .object({
    tool_name: z.string().min(1),
    arguments: z.record(z.string(), z.unknown()),
    call_id: z.string().optional(),
  })
  .strict();

export type ToolCallPayload = z.infer<typeof ToolCallPayloadSchema>;

export function parseToolCallPayload(input: unknown): ToolCallPayload {
  const result = ToolCallPayloadSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("ToolCallPayload", result.error, input);
  }
  return result.data;
}

export function safeParseToolCallPayload(input: unknown) {
  return ToolCallPayloadSchema.safeParse(input);
}
