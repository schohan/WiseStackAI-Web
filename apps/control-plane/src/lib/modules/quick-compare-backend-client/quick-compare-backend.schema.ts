import { z } from "zod";
import {
  QuickCompareRunRequestSchema,
  QuickCompareRunResultSchema,
  QuickCompareRunStatusSchema,
} from "../cross-service-contracts";

export const QuickCompareSubmitResponseSchema = z.object({
  job_id: z.string().min(1),
  status: z.string().min(1),
  scenario: z.string().optional(),
});

export type QuickCompareSubmitResponse = z.infer<typeof QuickCompareSubmitResponseSchema>;

export { QuickCompareRunStatusSchema, QuickCompareRunResultSchema };

export class QuickCompareBackendError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "QuickCompareBackendError";
  }
}

export type QuickCompareSubmitPayload = z.infer<typeof QuickCompareRunRequestSchema>;
