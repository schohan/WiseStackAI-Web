import { RANK_EXCLUDED_METRIC_IDS } from "./benchmark.schema";

const EXCLUDED = new Set<string>(RANK_EXCLUDED_METRIC_IDS);

export interface RankedModel {
  modelId: string;
  scores: Record<string, number>;
  /** Null when unknown; it then loses a tie to any known cost. */
  cost: number | null;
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
  if (left.cost !== right.cost) {
    if (left.cost === null) return -1;
    if (right.cost === null) return 1;
    return right.cost - left.cost;
  }
  return right.latencyMs - left.latencyMs;
}

/** The first of these a run scores decides the order by itself. */
const DECIDING_METRICS = ["routing_ticket_pass", "rubric_score", "field_accuracy", "factual_correctness", "ndcg_at_5"] as const;

/** The chosen metrics that rank the models: one that decides alone, or several averaged. Empty when none can. */
export function rankingMetrics(metrics: readonly string[]): string[] {
  // The user's own definition of a good answer comes before the rest.
  const deciding = DECIDING_METRICS.find((metric) => metrics.includes(metric));
  return deciding ? [deciding] : metrics.filter((metric) => !EXCLUDED.has(metric));
}

export function rankingQuality(scores: Record<string, number>): number {
  const entries = rankingMetrics(Object.keys(scores).filter((metric) => typeof scores[metric] === "number" && !metric.startsWith("field:")))
    .map((metric) => [metric, scores[metric]!] as const);
  if (entries.length === 0) return 0;
  return entries.reduce((sum, [, value]) => sum + value, 0) / entries.length;
}
