/**
 * What Quick Compare can do with a benchmark scenario. This isn't the catalog's `runsSupported`,
 * which is about benchmark runs: Quick Compare generates images, and can't call embedding models.
 */

/** Scenarios whose models Quick Compare has no way to call. */
const CANNOT_COMPARE: ReadonlySet<string> = new Set([
	"EMBEDDINGS_SEARCH",
	"RERANKING",
	"VIDEO_UNDERSTANDING",
	"VIDEO_GENERATION",
	"SPEECH_TO_TEXT",
	"TEXT_TO_SPEECH",
	"SPEECH_TRANSLATION",
]);

/** Scenarios whose models need a different kind of call from plain text. */
const SCENARIO_CATEGORIES: Readonly<Record<string, string>> = {
	IMAGE_GENERATION: "text-to-image",
};

export function canQuickCompareScenario(scenarioId: string | null | undefined): boolean {
	return !scenarioId || !CANNOT_COMPARE.has(scenarioId);
}

/** The run category a scenario needs, or undefined when plain text generation is right. */
export function quickCompareScenarioCategory(scenarioId: string | null | undefined): string | undefined {
	return scenarioId ? SCENARIO_CATEGORIES[scenarioId] : undefined;
}

/** Scenarios grouped by category for a picker, both in name order. */
export function groupScenariosByCategory<T extends { title: string; category: string }>(
	scenarios: readonly T[],
): { category: string; scenarios: T[] }[] {
	const groups = new Map<string, T[]>();
	for (const scenario of scenarios) groups.set(scenario.category, [...(groups.get(scenario.category) ?? []), scenario]);
	return [...groups]
		.map(([category, items]) => ({ category, scenarios: items.sort((a, b) => a.title.localeCompare(b.title)) }))
		.sort((a, b) => a.category.localeCompare(b.category));
}

/** Whether a model can be asked for an image. The "Generate" task also lists video models. */
export function modelMakesImages(model: {
	capabilities?: readonly string[];
	discoveryCapabilities?: readonly string[];
}): boolean {
	return [...(model.capabilities ?? []), ...(model.discoveryCapabilities ?? [])].includes("Text-to-image");
}
