import { z } from "zod";
import {
  TrialRunRequestSchema,
  TrialRunResultSchema,
  TrialRunStatusSchema,
} from "../cross-service-contracts";

export const TrialSubmitResponseSchema = z.object({
  job_id: z.string().min(1),
  status: z.literal("queued"),
  scenario: z.string().optional(),
});

export type TrialSubmitResponse = z.infer<typeof TrialSubmitResponseSchema>;

export { TrialRunStatusSchema, TrialRunResultSchema };

export class TrialBackendError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "TrialBackendError";
  }
}

export type TrialSubmitPayload = z.infer<typeof TrialRunRequestSchema>;
