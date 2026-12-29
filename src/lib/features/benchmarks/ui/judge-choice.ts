/** Which model a new benchmark starts with as its judge. Pure. */
import { modelAccessGap, type ModelAccess } from "../../../find/model-access";
import { filterModels } from "../../../find/model-filter";
import type { RegistryModelForMatch } from "../../../find/scenario-model-match";

/**
 * Strong general models that follow a scoring instruction well, best first. Matched on the end of
 * the model's id ("anthropic/claude-opus-5.5"); one the catalog no longer has is skipped.
 */
const SUGGESTED = ["claude-opus-5.5", "gpt-6.2-sol", "gemini-4-carbon", "claude-sonnet-5.5", "gpt-6.3-astra", "gemini-4-argon"];

type JudgeModel = Pick<RegistryModelForMatch, "_id" | "displayName" | "identifier" | "creatorSlug" | "capabilities">;

/** Judges answer in text; image, speech and embedding models can't. The labels are the catalog's. */
export function canJudge(model: Pick<JudgeModel, "capabilities">): boolean {
	return !model.capabilities?.length || model.capabilities.some((label) => label === "Text-to-text" || label === "Chat");
}

/** Models that can judge and pass the organization's model access lists (a judge sees the dataset), the ones being compared last. */
export function allowedJudges(models: readonly RegistryModelForMatch[], access: ModelAccess | null, candidateIds: ReadonlySet<string>): RegistryModelForMatch[] {
	return filterModels(models.filter(canJudge), {
		orgGap: (model) => modelAccessGap({ creatorSlug: model.creatorSlug ?? model.identifier.split("/")[0].toLowerCase(), hosts: model.hosts }, access),
		discoveryCapabilitiesOf: () => [],
	}).allowed.sort((left, right) =>
		Number(candidateIds.has(left._id)) - Number(candidateIds.has(right._id)) || left.displayName.localeCompare(right.displayName));
}

export function suggestedJudges<M extends JudgeModel>(choices: readonly M[]): M[] {
	return SUGGESTED.flatMap((id) => choices.find((model) => model.identifier === id || model.identifier.endsWith(`/${id}`)) ?? []);
}

/**
 * The judge to start with: a suggested model that isn't being compared. The project's last judge
 * wins when it is one of them, so runs stay comparable; then one by another maker than the models
 * compared, since models tend to favour their own family. Null when none is available.
 */
export function startingJudge<M extends JudgeModel>(
	choices: readonly M[],
	candidateIds: ReadonlySet<string>,
	lastJudgeId?: string | null,
): { model: M; reason: string } | null {
	const free = suggestedJudges(choices).filter((model) => !candidateIds.has(model._id));
	const last = free.find((model) => model._id === lastJudgeId);
	if (last) return { model: last, reason: "The judge this project used last." };
	const makers = new Set(choices.filter((model) => candidateIds.has(model._id)).map((model) => model.creatorSlug));
	const neutral = free.find((model) => !makers.has(model.creatorSlug));
	if (neutral) return { model: neutral, reason: "Suggested: a strong general model, from a different maker than the models you compare." };
	return free[0] ? { model: free[0], reason: "Suggested: a strong general model that isn't one of those you compare." } : null;
}
