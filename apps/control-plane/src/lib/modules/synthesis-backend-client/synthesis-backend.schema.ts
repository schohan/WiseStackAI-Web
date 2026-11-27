import { z } from "zod";
import {
  GoldenSynthesisResultSchema,
  GoldenSynthesisStatusSchema,
  GoldenSynthesisRequestSchema,
} from "../cross-service-contracts";

export const SynthesisSubmitResponseSchema = z.object({
  job_id: z.string().min(1),
  status: z.string().min(1),
  scenario: z.enum(["mock", "live"]).optional(),
});

export type SynthesisSubmitResponse = z.infer<typeof SynthesisSubmitResponseSchema>;

export { GoldenSynthesisStatusSchema, GoldenSynthesisResultSchema };

export class SynthesisBackendError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "SynthesisBackendError";
  }
}

export type SynthesisSubmitPayload = z.infer<typeof GoldenSynthesisRequestSchema>;
