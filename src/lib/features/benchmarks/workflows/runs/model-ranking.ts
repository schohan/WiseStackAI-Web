import { RANK_EXCLUDED_METRIC_IDS } from "./benchmark.schema";

const EXCLUDED = new Set<string>(RANK_EXCLUDED_METRIC_IDS);

export interface RankedModel {
  modelId: string;
  scores: Record<string, number>;
  cost: number;
  latencyMs: number;
  selfJudged?: boolean;
}

export interface AssignedRank {
  modelId: string;
  rank: number;
  selfJudged: boolean;
}

/**
 * Rank on factual correctness when a reference score exists, then cost, then latency.
 * Faithfulness, relevancy, retriever, and safety scores stay out of that order.
 * A model that judged itself is left unranked.
 */
export function assignModelRanks(models: RankedModel[], judgeModelId?: string): AssignedRank[] {
  const eligible = models.filter((model) => model.modelId !== judgeModelId);
  const excluded = models.filter((model) => model.modelId === judgeModelId);
  const ranked = [...eligible].sort((left, right) => compareRank(right, left));
  return [
    ...ranked.map((model, index) => ({
      modelId: model.modelId,
      rank: index + 1,
      selfJudged: false,
    })),
    ...excluded.map((model) => ({
      modelId: model.modelId,
      rank: 0,
      selfJudged: true,
    })),
  ];
}

function rankValue(model: RankedModel): number {
  return rankingQuality(model.scores);
}

function compareRank(left: RankedModel, right: RankedModel): number {
  const quality = rankValue(left) - rankValue(right);
  if (quality !== 0) return quality;
  if (left.cost !== right.cost) return right.cost - left.cost;
  return right.latencyMs - left.latencyMs;
}

export function rankingQuality(scores: Record<string, number>): number {
  if (typeof scores.routing_ticket_pass === "number") return scores.routing_ticket_pass;
  // The user's own definition of a good answer comes first.
  if (typeof scores.rubric_score === "number") return scores.rubric_score;
  if (typeof scores.field_accuracy === "number") return scores.field_accuracy;
  if (typeof scores.factual_correctness === "number") return scores.factual_correctness;
  if (typeof scores.ndcg_at_5 === "number") return scores.ndcg_at_5;
  const entries = Object.entries(scores).filter(([metric]) => !EXCLUDED.has(metric) && !metric.startsWith("field:"));
  if (entries.length === 0) return 0;
  return entries.reduce((sum, [, value]) => sum + value, 0) / entries.length;
}
