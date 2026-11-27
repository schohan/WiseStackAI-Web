import type { ObjectId } from "mongodb";

export const PLATFORM_JOBS_COLLECTION = "platformJobs";

export type PlatformJobType = "registry_refresh";

export type PlatformJobCadence = "hourly" | "daily" | "weekly";

export interface PlatformJobSchedule {
  cadence: PlatformJobCadence;
  /** Minute of the hour, 0–59. Used by every cadence. */
  minuteUtc: number;
  /** Hour of the day, 0–23. Stored as 0 for hourly jobs. */
  hourUtc: number;
  /** 0 = Sunday … 6 = Saturday. Stored as 0 unless the cadence is weekly. */
  weekdayUtc: number;
}

export interface PlatformJobConfig {
  providerConnectionIds: ObjectId[];
}

export interface PlatformJobDocument {
  _id: ObjectId;
  name: string;
  type: PlatformJobType;
  enabled: boolean;
  schedule: PlatformJobSchedule;
  config: PlatformJobConfig;
  nextRunAt: Date;
  lastRunAt?: Date;
  lastScheduledAt?: Date;
  lastError?: string;
  schedulerLeaseId?: string;
  schedulerLeaseExpiresAt?: Date;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export class PlatformJobValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformJobValidationError";
  }
}

export class PlatformJobNotFoundError extends Error {
  constructor(id: string) {
    super(`Job not found: ${id}`);
    this.name = "PlatformJobNotFoundError";
  }
}

export class PlatformJobConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformJobConflictError";
  }
}
