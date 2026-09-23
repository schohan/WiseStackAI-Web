import { z } from "zod";
import {
  ModelMatcherRunRequestSchema,
  ModelMatcherRunResultSchema,
  ModelMatcherRunStatusSchema,
} from "../cross-service-contracts";

export const ModelMatcherSubmitResponseSchema = z.object({
  job_id: z.string().min(1),
  status: z.literal("queued"),
  scenario: z.string().optional(),
});

export type ModelMatcherSubmitResponse = z.infer<typeof ModelMatcherSubmitResponseSchema>;

export { ModelMatcherRunStatusSchema, ModelMatcherRunResultSchema };

export class ModelMatcherBackendError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ModelMatcherBackendError";
  }
}

export type ModelMatcherSubmitPayload = z.infer<typeof ModelMatcherRunRequestSchema>;
