export type BenchmarkCreationStepId =
	| "scenario"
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
		id: "scenario",
		label: "Scenario",
		description: "What this benchmark tests. It suggests models, datasets and metrics.",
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
		description: "Check what will be scored and how, then submit.",
	},
];

export function stepIndex(stepId: BenchmarkCreationStepId): number {
	return BENCHMARK_CREATION_STEPS.findIndex((s) => s.id === stepId);
}

/** What the wizard already has. Later steps stay locked until these are set. */
export interface BenchmarkStepGate {
	hasScenario: boolean;
	modelCount: number;
	hasDataset: boolean;
	/** False for "Shortlist only" scenarios: runs can't call their models yet, so setup ends at Models. */
	runsSupported?: boolean;
}

export const SHORTLIST_ONLY_REASON = "Runs can't call these models yet";

export function canSelectBenchmarkStep(
	step: BenchmarkCreationStepId,
	gate: BenchmarkStepGate,
): boolean {
	if (step === "scenario") return true;
	if (!gate.hasScenario) return false;
	if (step === "models") return true;
	if (gate.runsSupported === false) return false;
	if (step === "dataset") return gate.modelCount > 0;
	return gate.modelCount > 0 && gate.hasDataset;
}

export function benchmarkStepBlockedReason(
	step: BenchmarkCreationStepId,
	gate: BenchmarkStepGate,
): string | null {
	if (canSelectBenchmarkStep(step, gate)) return null;
	if (!gate.hasScenario) return "Choose a scenario first";
	if (gate.runsSupported === false) return SHORTLIST_ONLY_REASON;
	if (gate.modelCount <= 0) return "Select at least one model first";
	return "Attach a dataset first";
}

/** "Support bot benchmark 30 Nov 2026": a name to start from, editable on the Run step. */
export function defaultBenchmarkName(projectName: string, date = new Date()): string {
	const day = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
	const project = projectName.trim();
	return project ? `${project} benchmark ${day}` : `Benchmark ${day}`;
}

interface QuickCompareForShortlist {
	winnerInferenceId?: string;
	models: Array<{ inferenceId: string }>;
}

/**
 * Models to start a new benchmark's shortlist with: the winners recorded in this project's
 * Quick Compares, or else the models of its latest Quick Compare. `matches` are newest first;
 * models no longer in the catalog are skipped.
 */
export function preselectedShortlist(
	matches: QuickCompareForShortlist[],
	catalog: Array<{ _id: string; identifier: string }>,
): { modelIds: string[]; source: "winners" | "latest" | null } {
	const byInferenceId = new Map(catalog.map((model) => [model.identifier, model._id]));
	const resolve = (inferenceIds: string[]) => [
		...new Set(inferenceIds.flatMap((id) => (byInferenceId.has(id) ? [byInferenceId.get(id) as string] : []))),
	];
	const winners = resolve(matches.flatMap((match) => (match.winnerInferenceId ? [match.winnerInferenceId] : [])));
	if (winners.length > 0) return { modelIds: winners, source: "winners" };
	const latest = matches.find((match) => match.models.length > 0);
	const models = latest ? resolve(latest.models.map((model) => model.inferenceId)) : [];
	return models.length > 0 ? { modelIds: models, source: "latest" } : { modelIds: [], source: null };
}

/** True when any case sends an image, so every model must read images. */
export function casesNeedImages(samples: ReadonlyArray<{ files?: ReadonlyArray<{ mimeType: string }> }>): boolean {
	return samples.some((sample) => (sample.files ?? []).some((file) => file.mimeType.startsWith("image/")));
}

/** Shortlisted models that can't read images, by name, for the Run step's warning. */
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
