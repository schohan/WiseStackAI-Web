/** What "Start with a dataset" begins with, and which models a dataset rules out. Pure. */
interface ComparisonForStart {
	winnerInferenceId?: string;
	finalistInferenceIds?: string[];
}

/**
 * Models a dataset test starts with: those chosen in this project's comparisons, else the finalists of
 * the latest comparison that has any. `comparisons` are newest first; models no longer in the catalog are skipped.
 */
export function modelsToStartWith(
	comparisons: readonly ComparisonForStart[],
	catalog: ReadonlyArray<{ _id: string; identifier: string }>,
): { modelIds: string[]; source: "chosen" | "finalists" | null } {
	const byInferenceId = new Map(catalog.map((model) => [model.identifier, model._id]));
	const resolve = (inferenceIds: readonly string[]) => [...new Set(inferenceIds.flatMap((id) => byInferenceId.get(id) ?? []))];
	const chosen = resolve(comparisons.flatMap((comparison) => comparison.winnerInferenceId ?? []));
	if (chosen.length > 0) return { modelIds: chosen, source: "chosen" };
	const finalists = resolve(comparisons.find((comparison) => comparison.finalistInferenceIds?.length)?.finalistInferenceIds ?? []);
	return finalists.length > 0 ? { modelIds: finalists, source: "finalists" } : { modelIds: [], source: null };
}

/** True when any case sends an image, so every model must read images. */
export function casesNeedImages(samples: ReadonlyArray<{ files?: ReadonlyArray<{ mimeType: string }> }>): boolean {
	return samples.some((sample) => (sample.files ?? []).some((file) => file.mimeType.startsWith("image/")));
}

/** Models picked that can't read images. */
export function shortlistWithoutImageInput<M extends { _id: string; displayName: string }>(
	selectedIds: Iterable<string>,
	catalog: readonly M[],
	readsImages: (model: M) => boolean,
): M[] {
	const byId = new Map(catalog.map((model) => [model._id, model]));
	return [...selectedIds].flatMap((id) => {
		const model = byId.get(id);
		return model && !readsImages(model) ? [model] : [];
	});
}
