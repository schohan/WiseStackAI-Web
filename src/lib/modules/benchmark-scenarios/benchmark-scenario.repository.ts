import type { Db, Filter } from "mongodb";
import {
  BENCHMARK_SCENARIOS_COLLECTION,
  type BenchmarkScenarioDocument,
  type BenchmarkScenarioFilters,
} from "./benchmark-scenario.schema";

export class BenchmarkScenarioRepository {
  constructor(private db: Db) {}

  async findAll(
    filters: BenchmarkScenarioFilters = {},
  ): Promise<BenchmarkScenarioDocument[]> {
    const query: Filter<BenchmarkScenarioDocument> = {};

    if (filters.category) {
      query.category = filters.category;
    }
    if (filters.recommendedOnly) {
      query.recommended = true;
    }
    if (filters.search?.trim()) {
      const searchRegex = { $regex: filters.search.trim(), $options: "i" };
      query.$or = [
        { id: searchRegex },
        { title: searchRegex },
        { category: searchRegex },
        { description: searchRegex },
        { enterpriseFunctions: searchRegex },
      ];
    }

    return this.db
      .collection<BenchmarkScenarioDocument>(BENCHMARK_SCENARIOS_COLLECTION)
      .find(query)
      .sort({ recommended: -1, category: 1, title: 1 })
      .toArray();
  }

  async findById(id: string): Promise<BenchmarkScenarioDocument | null> {
    return this.db
      .collection<BenchmarkScenarioDocument>(BENCHMARK_SCENARIOS_COLLECTION)
      .findOne({ id });
  }

  async count(): Promise<number> {
    return this.db
      .collection<BenchmarkScenarioDocument>(BENCHMARK_SCENARIOS_COLLECTION)
      .countDocuments();
  }
}
