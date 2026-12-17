/**
 * Which newly added registry models a model choice's new model watch reports. Pure, so the rule is
 * tested on its own; `prompt-watch-new-models.ts` feeds it from the registry.
 */

export interface NewModelCandidate {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  createdAt: Date;
  status: string;
  /** Registry capability labels, any case. */
  capabilities: string[];
  readsImages: boolean;
  /** Input plus output price per 1K tokens; null when the registry has no price. */
  price: number | null;
}

export interface NewModelRule {
  /** Only models added after this (when the watch was turned on). */
  since: Date;
  /** The chosen model: never reported, and the price ceiling. */
  chosenInferenceId: string;
  chosenPrice: number | null;
  /** The comparison category's capabilities; a model needs one. Empty: no capability rule. */
  capabilities: readonly string[];
  /** The comparison had files, so the model must read images. */
  needsImages: boolean;
  /** Already reported for this watch. */
  alreadyReported: ReadonlySet<string>;
}

/** Input plus output price per 1K tokens, or null when either is missing. */
export function blendedPrice(pricing: unknown): number | null {
  const row = pricing as { input1kTokens?: unknown; output1kTokens?: unknown } | null | undefined;
  const input = Number(row?.input1kTokens);
  const output = Number(row?.output1kTokens);
  return row && Number.isFinite(input) && Number.isFinite(output) ? input + output : null;
}

/**
 * Why a candidate isn't reported, or null when it is. A model with no price only passes when the
 * chosen model has none either.
 */
export function newModelMiss(candidate: NewModelCandidate, rule: NewModelRule): string | null {
  if (candidate.inferenceId === rule.chosenInferenceId) return "the chosen model";
  if (rule.alreadyReported.has(candidate.inferenceId)) return "already reported";
  if (candidate.createdAt <= rule.since) return "added before the watch";
  if (candidate.status !== "active") return "not active";
  if (rule.capabilities.length > 0) {
    const has = new Set(candidate.capabilities.map((label) => label.trim().toLowerCase()));
    if (!rule.capabilities.some((label) => has.has(label.toLowerCase()))) return "missing capabilities";
  }
  if (rule.needsImages && !candidate.readsImages) return "can't read images";
  if (rule.chosenPrice !== null) {
    if (candidate.price === null) return "no price";
    if (candidate.price > rule.chosenPrice) return "pricier";
  }
  return null;
}

/** The candidates to report, newest first. */
export function matchNewModels(candidates: readonly NewModelCandidate[], rule: NewModelRule): NewModelCandidate[] {
  return candidates
    .filter((candidate) => newModelMiss(candidate, rule) === null)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}
