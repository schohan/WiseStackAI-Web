import type { ObjectId } from "mongodb";

export const REGISTRY_REFRESH_JOBS_COLLECTION = "registryRefreshJobs";

export type RegistryRefreshJobStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export type RegistryRefreshTrigger = "manual" | "scheduled";

export type RegistryRefreshSource =
  | "openrouter"
  | "artificial-analysis"
  | "openai-compatible"
  | "anthropic";

export interface RegistryRefreshStats {
  providersCreated: number;
  providersUpdated: number;
  modelsCreated: number;
  modelsUpdated: number;
  modelsSkipped: number;
  totalFetched: number;
  endpointsFetched: number;
  endpointsErrors: number;
  artificialAnalysisMatched: number;
  errors: string[];
}

export function emptyRegistryRefreshStats(): RegistryRefreshStats {
  return {
    providersCreated: 0,
    providersUpdated: 0,
    modelsCreated: 0,
    modelsUpdated: 0,
    modelsSkipped: 0,
    totalFetched: 0,
    endpointsFetched: 0,
    endpointsErrors: 0,
    artificialAnalysisMatched: 0,
    errors: [],
  };
}

export interface RegistryRefreshJobDocument {
  _id: ObjectId;
  status: RegistryRefreshJobStatus;
  trigger: RegistryRefreshTrigger;
  sources: RegistryRefreshSource[];
  /** Set when the job refreshes one superadmin provider connection. */
  providerConnectionId?: ObjectId;
  progress: number;
  currentStep?: string;
  stats: RegistryRefreshStats;
  errorMessage?: string;
  createdBy: ObjectId;
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
}

export interface TriggerRegistryRefreshInput {
  sources?: RegistryRefreshSource[];
  trigger?: RegistryRefreshTrigger;
  providerConnectionId?: ObjectId;
}

export class RegistryRefreshJobNotFoundError extends Error {
  constructor(id: string) {
    super(`Registry refresh job not found: ${id}`);
    this.name = "RegistryRefreshJobNotFoundError";
  }
}

export class RegistryRefreshJobConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RegistryRefreshJobConflictError";
  }
}
