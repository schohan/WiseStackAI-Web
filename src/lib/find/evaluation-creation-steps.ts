export type EvaluationCreationStepId =
	| "details"
	| "models"
	| "dataset"
	| "run"
	| "results"
	| "history";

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
		description:
			"Pick a scenario to filter the registry, then shortlist the models you want to evaluate.",
	},
	{
		id: "dataset",
		label: "Dataset",
		description: "Attach a golden dataset from your library or upload a new one.",
	},
	{
		id: "run",
		label: "Run",
		description: "Review settings and start the evaluation.",
	},
	{
		id: "results",
		label: "Results",
		description: "Compare models and save your production pick.",
	},
	{
		id: "history",
		label: "Run history",
		description: "View this run and any follow-up drift evaluations.",
	},
];

export function stepIndex(stepId: EvaluationCreationStepId): number {
	return EVALUATION_CREATION_STEPS.findIndex((s) => s.id === stepId);
}
