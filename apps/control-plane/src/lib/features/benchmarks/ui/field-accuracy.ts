/** Rows for the "Accuracy by field" grid, built from per-model summary scores (`field:<name>` keys). */

export const FIELD_SCORE_PREFIX = "field:";

export interface FieldGridModel {
	modelId: string;
	name: string;
	scores: Record<string, number>;
}

export interface FieldGridRow {
	field: string;
	cells: Array<{ modelId: string; value: number | null; best: boolean }>;
}

/** One row per field, in first-seen order. The best value per row is marked when two or more models ran. */
export function fieldGridRows(models: FieldGridModel[]): FieldGridRow[] {
	const keys: string[] = [];
	for (const model of models) {
		for (const key of Object.keys(model.scores)) {
			if (key.startsWith(FIELD_SCORE_PREFIX) && !keys.includes(key)) keys.push(key);
		}
	}
	return keys.map((key) => {
		const values = models.map((model) => (typeof model.scores[key] === "number" ? model.scores[key] : null));
		const present = values.filter((value): value is number => value !== null);
		const top = present.length > 0 ? Math.max(...present) : null;
		return {
			field: key.slice(FIELD_SCORE_PREFIX.length),
			cells: models.map((model, index) => ({
				modelId: model.modelId,
				value: values[index],
				best: models.length > 1 && top !== null && values[index] === top,
			})),
		};
	});
}
