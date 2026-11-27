/** Models assigned to an evaluation that have never appeared in a completed run. */
export function unevaluatedModelIds(
	assignedModelIds: string[],
	evaluatedModelIds: Iterable<string>,
): string[] {
	const evaluated = new Set(evaluatedModelIds);
	const seen = new Set<string>();
	const pending: string[] = [];
	for (const id of assignedModelIds) {
		if (!id || evaluated.has(id) || seen.has(id)) continue;
		seen.add(id);
		pending.push(id);
	}
	return pending;
}
