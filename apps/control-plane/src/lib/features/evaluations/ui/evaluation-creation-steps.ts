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
		description: "Choose a saved dataset or a sample template. Upload and Generate add a new one.",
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

/** What the wizard already has. Later steps stay locked until these are set. */
export interface EvaluationStepGate {
	name: string;
	modelCount: number;
	hasDataset: boolean;
}

export function canSelectEvaluationStep(
	step: EvaluationCreationStepId,
	gate: EvaluationStepGate,
): boolean {
	const named = gate.name.trim().length > 0;
	if (step === "details") return true;
	if (step === "models") return named;
	if (step === "dataset") return named && gate.modelCount > 0;
	return named && gate.modelCount > 0 && gate.hasDataset;
}

export function evaluationStepBlockedReason(
	step: EvaluationCreationStepId,
	gate: EvaluationStepGate,
): string | null {
	if (canSelectEvaluationStep(step, gate)) return null;
	if (!gate.name.trim()) return "Add an evaluation title first";
	if (gate.modelCount <= 0) return "Select at least one model first";
	return "Attach a dataset first";
}
