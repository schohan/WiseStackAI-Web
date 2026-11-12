import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Execution Plane → Sandbox Runtime.
 * Mirrors `contracts/sandbox-spawn-request.schema.json` ($id v1).
 *
 * Owned by the Python project; the TS side validates this only in tests
 * and for typing the boundary.
 */
export const SandboxToolEntrySchema = z
  .object({
    name: z.string().min(1),
    type: z.enum(["mock", "real", "hybrid"]),
    spec: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

export const SandboxLimitsSchema = z
  .object({
    memory_mb: z.number().int().positive().optional(),
    cpu_limit: z.number().nonnegative().optional(),
    timeout_seconds: z.number().int().positive().optional(),
  })
  .strict();

export const SandboxSpawnRequestSchema = z
  .object({
    sandbox_id: z.string().min(1),
    agent_config: z.record(z.string(), z.unknown()),
    task: z.record(z.string(), z.unknown()),
    tool_registry: z.array(SandboxToolEntrySchema).optional(),
    limits: SandboxLimitsSchema.optional(),
  })
  .strict();

export type SandboxToolEntry = z.infer<typeof SandboxToolEntrySchema>;
export type SandboxLimits = z.infer<typeof SandboxLimitsSchema>;
export type SandboxSpawnRequest = z.infer<typeof SandboxSpawnRequestSchema>;

export function parseSandboxSpawnRequest(input: unknown): SandboxSpawnRequest {
  const result = SandboxSpawnRequestSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError(
      "SandboxSpawnRequest",
      result.error,
      input,
    );
  }
  return result.data;
}

export function safeParseSandboxSpawnRequest(input: unknown) {
  return SandboxSpawnRequestSchema.safeParse(input);
}
