import type { ObjectId } from "mongodb";
import type { ExecutionStatus } from "../cross-service-contracts/execution-status-update";
import type { GeneratedAsset } from "../../generated-output";
import type { ProviderUsage } from "../../provider-usage";

export const QUICK_PROMPTS_COLLECTION = "quickPrompts";

export const QUICK_PROMPT_MAX_CHARS = 8_000;

export const QUICK_PROMPT_ACTIVE_STATUSES = ["queued", "running"] as const;
export const QUICK_PROMPT_TERMINAL_STATUSES = ["completed", "failed", "cancelled"] as const;

export interface QuickPromptOutput {
  text?: string;
  assets?: GeneratedAsset[];
  error?: string;
  latencyMs?: number;
  tokenCount?: number;
  usage?: ProviderUsage;
}

export interface QuickPromptDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  createdBy: ObjectId;
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  prompt: string;
  status: ExecutionStatus;
  promptTemplateId?: ObjectId;
  promptTemplateEdited?: boolean;
  /** Team that started the prompt, when the caller has one. */
  teamId?: ObjectId | null;
  projectId?: ObjectId | null;
  /** Workspace preset id. */
  presetId?: ObjectId | null;
  /** Upstream connection billed for this prompt. */
  billingProvider?: string;
  billingConnectionId?: string;
  output?: QuickPromptOutput;
  creditsEstimated: number;
  creditsCharged: number;
  executionJobId?: string;
  errorMessage?: string;
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export class QuickPromptNotFoundError extends Error {
  constructor(id: string) {
    super(`Quick prompt "${id}" was not found`);
    this.name = "QuickPromptNotFoundError";
  }
}

export class QuickPromptInvalidStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuickPromptInvalidStateError";
  }
}
