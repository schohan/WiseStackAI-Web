export type BenchmarkCreationStepId =
	| "details"
	| "models"
	| "dataset"
	| "run";

export interface BenchmarkCreationStep {
	id: BenchmarkCreationStepId;
	label: string;
	description: string;
}

export const BENCHMARK_CREATION_STEPS: BenchmarkCreationStep[] = [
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
		description: "Choose metrics from your dataset and submit the benchmark job.",
	},
];

export function stepIndex(stepId: BenchmarkCreationStepId): number {
	return BENCHMARK_CREATION_STEPS.findIndex((s) => s.id === stepId);
}

/** What the wizard already has. Later steps stay locked until these are set. */
export interface BenchmarkStepGate {
	name: string;
	modelCount: number;
	hasDataset: boolean;
}

export function canSelectBenchmarkStep(
	step: BenchmarkCreationStepId,
	gate: BenchmarkStepGate,
): boolean {
	const named = gate.name.trim().length > 0;
	if (step === "details") return true;
	if (step === "models") return named;
	if (step === "dataset") return named && gate.modelCount > 0;
	return named && gate.modelCount > 0 && gate.hasDataset;
}

export function benchmarkStepBlockedReason(
	step: BenchmarkCreationStepId,
	gate: BenchmarkStepGate,
): string | null {
	if (canSelectBenchmarkStep(step, gate)) return null;
	if (!gate.name.trim()) return "Add a benchmark title first";
	if (gate.modelCount <= 0) return "Select at least one model first";
	return "Attach a dataset first";
}
