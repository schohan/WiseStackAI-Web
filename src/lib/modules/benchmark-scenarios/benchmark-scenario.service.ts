import { ObjectId, type Db } from "mongodb";
import { BENCHMARK_SCENARIO_SEEDS } from "./benchmark-scenario.catalog";
import { BenchmarkScenarioRepository } from "./benchmark-scenario.repository";
import {
  BenchmarkScenarioNotFoundError,
  type BenchmarkScenarioDocument,
  type BenchmarkScenarioFilters,
} from "./benchmark-scenario.schema";

/** Which datasets fit is decided in code, so scenarios stored before a change to it follow the catalog too. */
function withDatasetTypes(scenario: BenchmarkScenarioDocument): BenchmarkScenarioDocument {
  const seed = BENCHMARK_SCENARIO_SEEDS.find((item) => item.id === scenario.id);
  return seed ? { ...scenario, datasetTaskTypes: seed.datasetTaskTypes } : scenario;
}

export class BenchmarkScenarioService {
  private repo: BenchmarkScenarioRepository;

  constructor(db: Db) {
    this.repo = new BenchmarkScenarioRepository(db);
  }

  async listScenarios(
    filters: BenchmarkScenarioFilters = {},
  ): Promise<BenchmarkScenarioDocument[]> {
    const scenarios = await this.repo.findAll(filters);
    if (scenarios.length > 0 || filters.search || filters.category || filters.recommendedOnly) {
      return scenarios.map(withDatasetTypes);
    }

    // Dev fallback so the UI works before seeds are applied locally.
    const now = new Date();
    return BENCHMARK_SCENARIO_SEEDS.map((scenario) => ({
      _id: new ObjectId(),
      ...scenario,
      createdAt: now,
      updatedAt: now,
    }));
  }

  async getScenario(id: string): Promise<BenchmarkScenarioDocument> {
    const scenario = await this.repo.findById(id);
    if (scenario) return withDatasetTypes(scenario);

    const seed = BENCHMARK_SCENARIO_SEEDS.find((s) => s.id === id);
    if (seed) {
      const now = new Date();
      return {
        _id: new ObjectId(),
        ...seed,
        createdAt: now,
        updatedAt: now,
      };
    }

    throw new BenchmarkScenarioNotFoundError(id);
  }
}
