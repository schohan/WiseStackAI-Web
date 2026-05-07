import { ObjectId, type Db } from "mongodb";
import { EVALUATION_SCENARIO_SEEDS } from "./evaluation-scenario.catalog";
import { EvaluationScenarioRepository } from "./evaluation-scenario.repository";
import {
  EvaluationScenarioNotFoundError,
  type EvaluationScenarioDocument,
  type EvaluationScenarioFilters,
} from "./evaluation-scenario.schema";

export class EvaluationScenarioService {
  private repo: EvaluationScenarioRepository;

  constructor(db: Db) {
    this.repo = new EvaluationScenarioRepository(db);
  }

  async listScenarios(
    filters: EvaluationScenarioFilters = {},
  ): Promise<EvaluationScenarioDocument[]> {
    const scenarios = await this.repo.findAll(filters);
    if (scenarios.length > 0 || filters.search || filters.category || filters.recommendedOnly) {
      return scenarios;
    }

    // Dev fallback so the UI works before seeds are applied locally.
    const now = new Date();
    return EVALUATION_SCENARIO_SEEDS.map((scenario) => ({
      _id: new ObjectId(),
      ...scenario,
      createdAt: now,
      updatedAt: now,
    }));
  }

  async getScenario(id: string): Promise<EvaluationScenarioDocument> {
    const scenario = await this.repo.findById(id);
    if (scenario) return scenario;

    const seed = EVALUATION_SCENARIO_SEEDS.find((s) => s.id === id);
    if (seed) {
      const now = new Date();
      return {
        _id: new ObjectId(),
        ...seed,
        createdAt: now,
        updatedAt: now,
      };
    }

    throw new EvaluationScenarioNotFoundError(id);
  }
}
