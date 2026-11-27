import type { ObjectId } from "mongodb";

export const EVALUATION_SCENARIOS_COLLECTION = "evaluationScenarios";

export type ScenarioInteractionPattern = "sync" | "batch" | "streaming";
export type ScenarioSensitivity = "low" | "medium" | "high" | "critical";

export interface EvaluationScenarioDocument {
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
  createdAt: Date;
  updatedAt: Date;
}

export interface EvaluationScenarioFilters {
  category?: string;
  search?: string;
  recommendedOnly?: boolean;
}

export class EvaluationScenarioNotFoundError extends Error {
  constructor(id: string) {
    super(`Evaluation scenario "${id}" not found`);
    this.name = "EvaluationScenarioNotFoundError";
  }
}
