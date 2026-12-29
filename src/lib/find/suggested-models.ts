import { hasKnownPrice, type PerKPricing } from "./model-pricing";

/** How many models a new comparison starts with. */
export const SUGGESTED_MODELS = 3;
/** Above this, the composer says reading and voting takes a while. It never stops the run. */
export const COMFORTABLE_MODELS_MAX = 7;
/** How far down the ranking to look for a cheaper model, so price never brings in a weak one. */
const LOWER_COST_POOL = 10;

export interface SuggestionCandidate {
	modelId: string;
	inferenceId: string;
	creator: string;
	pricing?: PerKPricing;
}

export interface SuggestedModel {
	modelId: string;
	/** Why it is suggested, in a few words. */
	reason: string;
}

/**
 * A small, varied set to start from: the highest rated model, the highest rated from another creator,
 * and one of the highest rated that costs half as much or less. Gaps are filled in ranking order.
 *
 * `ranking` is inference ids, best first. `candidates` are the models the person may use here.
 * Routers are left out: they answer with a different model each time.
 */
export function pickSuggestedModels(ranking: readonly string[], candidates: readonly SuggestionCandidate[]): SuggestedModel[] {
	const byId = new Map(candidates.map((model) => [model.inferenceId, model]));
	const rated = ranking.flatMap((id) => {
		const model = byId.get(id);
		return model && hasKnownPrice(model.pricing) ? [{ ...model, price: model.pricing.input1kTokens + model.pricing.output1kTokens }] : [];
	});
	const top = rated[0];
	if (!top) return [];
	const picks: SuggestedModel[] = [{ modelId: top.modelId, reason: "Highest rated" }];
	const add = (model: { modelId: string } | undefined, reason: string) => {
		if (model && picks.length < SUGGESTED_MODELS) picks.push({ modelId: model.modelId, reason });
	};
	const left = () => rated.filter((model) => !picks.some((pick) => pick.modelId === model.modelId));

	add(left().find((model) => model.creator !== top.creator), "Highest rated from another creator");
	// A price of 0 is a free tier or missing data, so it isn't offered as the cheaper choice.
	const cheaper = left()
		.filter((model) => rated.indexOf(model) < LOWER_COST_POOL && model.price > 0 && model.price <= top.price / 2)
		.sort((a, b) => a.price - b.price)[0];
	add(cheaper, "Lower cost, still highly rated");
	while (picks.length < SUGGESTED_MODELS && left().length > 0) add(left()[0], "Next highest rated");
	return picks;
}
