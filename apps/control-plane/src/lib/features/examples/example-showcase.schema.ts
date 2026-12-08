import type { ObjectId } from "mongodb";
import type { ExampleKind } from "./example-catalog";

export const EXAMPLE_SHOWCASES_COLLECTION = "exampleShowcases";
export const PLATFORM_EXAMPLES_ORG_SLUG = "wisestack-examples";
export const PLATFORM_EXAMPLES_ORG_KIND = "platform-examples";
export const PLATFORM_EXAMPLE_CREDIT_FLOOR = 200;
export const PLATFORM_EXAMPLE_CREDIT_GRANT = 500;

export type ShowcaseStatus = "queued" | "running" | "completed" | "failed";

export interface ExampleSetup {
  categoryId: string;
  prompt?: string;
  context?: string;
  metrics?: string[];
  inferenceIds: string[];
  modelIds: string[];
  modelNames: string[];
  judgeModelId?: string;
  judgeInferenceId?: string;
  rowCount: number;
  /** mock when the cached run did not call a model. */
  runner?: "mock" | "live";
}

export interface ExampleShowcaseDocument {
  _id: ObjectId;
  key: string;
  kind: ExampleKind;
  scenarioId: string;
  title: string;
  description: string;
  status: ShowcaseStatus;
  setup?: ExampleSetup;
  snapshot?: Record<string, unknown>;
  sourceRunId?: string;
  error?: string;
  organizationId: ObjectId;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
}

export class ExampleMockModeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExampleMockModeError";
  }
}

export class ExampleInFlightError extends Error {
  constructor(message = "Clear the example cache after the current runs finish.") {
    super(message);
    this.name = "ExampleInFlightError";
  }
}

export class ExampleNotReadyError extends Error {
  constructor() {
    super("This example is not ready.");
    this.name = "ExampleNotReadyError";
  }
}

export class ExampleModelMissingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExampleModelMissingError";
  }
}
