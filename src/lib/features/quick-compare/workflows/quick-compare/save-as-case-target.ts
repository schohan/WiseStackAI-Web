/** Which dataset the save form should offer for this Quick Compare. */

export const SAVE_CASE_TASK_TYPES = ["question_answering", "field_extraction"] as const;
export type SaveCaseTaskType = (typeof SAVE_CASE_TASK_TYPES)[number];

export interface SaveCaseDatasetOption {
	_id: string;
	name: string;
	taskType?: string;
}

export function isSaveCaseTaskType(value: string | undefined): value is SaveCaseTaskType {
	return value === "question_answering" || value === "field_extraction";
}

/**
 * Prefer the dataset that already holds a case from this Quick Compare, and
 * switch the form to that dataset's kind. Otherwise keep the chosen kind.
 */
export function saveCaseTarget(
	datasets: SaveCaseDatasetOption[],
	taskType: SaveCaseTaskType,
	linkedId: string | null,
): { taskType: SaveCaseTaskType; target: string } {
	const linked = linkedId ? datasets.find((dataset) => dataset._id === linkedId) : undefined;
	if (linked && isSaveCaseTaskType(linked.taskType)) {
		return { taskType: linked.taskType, target: linked._id };
	}
	const match = datasets.find((dataset) => dataset.taskType === taskType);
	return { taskType, target: match?._id ?? "new" };
}
