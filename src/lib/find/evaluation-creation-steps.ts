export type EvaluationCreationStepId =
	| "details"
	| "models"
	| "dataset"
	| "run";

export interface EvaluationCreationStep {
	id: EvaluationCreationStepId;
	label: string;
	description: string;
}

export const EVALUATION_CREATION_STEPS: EvaluationCreationStep[] = [
	{
		id: "details",
		label: "Details",
		description: "Name and describe what you are comparing.",
	},
	{
		id: "models",
		label: "Models",
		description: "Filter by capability and shortlist the models you want to evaluate.",
	},
	{
		id: "dataset",
		label: "Dataset",
		description: "Attach a golden dataset from your library or upload a new one.",
	},
	{
		id: "run",
		label: "Run",
		description: "Choose metrics from your dataset and submit the evaluation job.",
	},
];

export function stepIndex(stepId: EvaluationCreationStepId): number {
	return EVALUATION_CREATION_STEPS.findIndex((s) => s.id === stepId);
}
