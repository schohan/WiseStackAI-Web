import { SCORING_CATEGORIES } from "../../../model-scoring/workflows/scoring/model-scoring.schema";
import {
  isLiveRunCategory,
  type LiveRunCategoryId,
} from "./live-run-categories";

/** Most specific live category wins when several capability chips are selected. */
const LIVE_CATEGORY_PRIORITY = [
  "tools",
  "structured-outputs",
  "code",
  "reasoning",
  "text-generation",
  "text-to-image",
] as const satisfies readonly LiveRunCategoryId[];

export interface DerivedQuickCompareCategory {
  categoryId: string;
  liveAllowed: boolean;
}

/**
 * Map selected capability chips to the scoring category stored on a match.
 * No chips: the category the scenario needs, else text generation. Only Text-to-text / Chat stay
 * on text generation.
 * Non-live chips alone block a live run.
 */
export function deriveQuickCompareCategory(
  filters: readonly string[],
  scenarioCategoryId?: string,
): DerivedQuickCompareCategory {
  if (filters.length === 0) {
    const categoryId = scenarioCategoryId ?? "text-generation";
    return { categoryId, liveAllowed: isLiveRunCategory(categoryId) };
  }

  const matchedIds = new Set<string>();
  for (const chip of filters) {
    for (const category of SCORING_CATEGORIES) {
      if ((category.capabilities as readonly string[]).includes(chip)) {
        matchedIds.add(category.id);
      }
    }
  }

  const liveMatch = LIVE_CATEGORY_PRIORITY.find((id) => matchedIds.has(id));
  if (liveMatch) {
    return { categoryId: liveMatch, liveAllowed: true };
  }

  const nonLive = SCORING_CATEGORIES.find((category) => matchedIds.has(category.id));
  return {
    categoryId: nonLive?.id ?? "text-generation",
    liveAllowed: nonLive ? isLiveRunCategory(nonLive.id) : false,
  };
}
