import type { Db, Filter } from "mongodb";
import {
  EVALUATION_SCENARIOS_COLLECTION,
  type EvaluationScenarioDocument,
  type EvaluationScenarioFilters,
} from "./evaluation-scenario.schema";

export class EvaluationScenarioRepository {
  constructor(private db: Db) {}

  async findAll(
    filters: EvaluationScenarioFilters = {},
  ): Promise<EvaluationScenarioDocument[]> {
    const query: Filter<EvaluationScenarioDocument> = {};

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
      .collection<EvaluationScenarioDocument>(EVALUATION_SCENARIOS_COLLECTION)
      .find(query)
      .sort({ recommended: -1, category: 1, title: 1 })
      .toArray();
  }

  async findById(id: string): Promise<EvaluationScenarioDocument | null> {
    return this.db
      .collection<EvaluationScenarioDocument>(EVALUATION_SCENARIOS_COLLECTION)
      .findOne({ id });
  }

  async count(): Promise<number> {
    return this.db
      .collection<EvaluationScenarioDocument>(EVALUATION_SCENARIOS_COLLECTION)
      .countDocuments();
  }
}
