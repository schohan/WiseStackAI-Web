import type { ObjectId } from "mongodb";

export const BENCHMARK_SCENARIOS_COLLECTION = "benchmarkScenarios";

export type ScenarioInteractionPattern = "sync" | "batch" | "streaming";
export type ScenarioSensitivity = "low" | "medium" | "high" | "critical";

export interface BenchmarkScenarioDocument {
  _id: ObjectId;
  id: string;
  title: string;
  category: string;
  description: string;
  enterpriseFunctions: string[];
  inputType: string[];
  outputType: string[];
  interactionPattern?: ScenarioInteractionPattern;
  latencySensitivity?: ScenarioSensitivity;
  accuracyImportance?: ScenarioSensitivity;
  costSensitivity?: ScenarioSensitivity;
  complianceRisk?: ScenarioSensitivity;
  evalMetrics: string[];
  goldenDatasetRequirements?: string;
  ragRequired?: boolean;
  fineTuningBenefit?: ScenarioSensitivity;
  recommended?: boolean;
  typicalUseCases: string[];
  /**
   * The model-step task filter this scenario starts from (a discovery category id, and
   * optionally one of its task ids). Admins can edit categories, so an unknown id is ignored.
   */
  discovery?: { categoryId: string; taskId?: string };
  /** Dataset task types that fit, beyond the scenario's own sample (e.g. bundled image samples). */
  datasetTaskTypes?: string[];
  /**
   * False when benchmark runs can't call these models yet (embeddings, speech, video and
   * media generation). The scenario still sets up the workspace and the model shortlist.
   */
  runsSupported?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface BenchmarkScenarioFilters {
  category?: string;
  search?: string;
  recommendedOnly?: boolean;
}

export class BenchmarkScenarioNotFoundError extends Error {
  constructor(id: string) {
    super(`Benchmark scenario "${id}" not found`);
    this.name = "BenchmarkScenarioNotFoundError";
  }
}
