/** Minimal shape for resolving model display names in journey summaries. */
export type ModelLabelSource = { modelId: string; modelName: string };

/** Human-readable model selection label for the journey summary strip. */
export function formatModelSelectionLabel(
	modelIds: string[],
	matches: ModelLabelSource[] = [],
): string {
	if (modelIds.length === 0) return "";

	const names = modelIds.map((id) => {
		const match = matches.find((m) => m.modelId === id);
		return match?.modelName ?? id;
	});

	if (names.length <= 3) return names.join(", ");
	return `${names.slice(0, 3).join(", ")} +${names.length - 3} more`;
}
