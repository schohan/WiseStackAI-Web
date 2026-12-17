/**
 * Where one benchmark stands: Dataset → Models → Run → Review → Approve. Shown at the top of the
 * benchmark's results page in place of the project-wide journey.
 */

export type BenchmarkStepId = "dataset" | "models" | "run" | "review" | "approve";
export type BenchmarkStepState = "done" | "current" | "todo";

export interface BenchmarkStep {
	id: BenchmarkStepId;
	label: string;
	state: BenchmarkStepState;
	/** One short line on where this step stands, when it says more than the label. */
	detail?: string;
}

/** The fields of a benchmark the steps read. */
export interface BenchmarkStepInput {
	status: string;
	datasetId?: string;
	modelIds?: string[];
	shortlistedModelIds?: string[];
	progress?: { completed: number; total: number };
	recommendation?: { status: string };
	approvedModel?: unknown;
}

const LABELS: Record<BenchmarkStepId, string> = {
	dataset: "Dataset",
	models: "Models",
	run: "Run",
	review: "Review",
	approve: "Approve",
};

const ORDER: BenchmarkStepId[] = ["dataset", "models", "run", "review", "approve"];

function runDetail(input: BenchmarkStepInput): string | undefined {
	if (input.status === "queued") return "Queued";
	if (input.status === "running") {
		return input.progress?.total ? `Running · ${input.progress.completed} of ${input.progress.total}` : "Running";
	}
	if (input.status === "failed") return "Failed: run it again";
	if (input.status === "cancelled") return "Cancelled: run it again";
	return undefined;
}

/** The step the benchmark is on; every step before it is done. */
function currentStep(input: BenchmarkStepInput): BenchmarkStepId | null {
	if (input.approvedModel) return null;
	const modelCount = (input.modelIds?.length || input.shortlistedModelIds?.length) ?? 0;
	if (!input.datasetId) return "dataset";
	if (modelCount === 0) return "models";
	if (input.status !== "completed") return "run";
	const review = input.recommendation?.status;
	if (review === "proposed" || review === "changes_requested") return "approve";
	return "review";
}

export function benchmarkSteps(input: BenchmarkStepInput): BenchmarkStep[] {
	const current = currentStep(input);
	const currentIndex = current ? ORDER.indexOf(current) : ORDER.length;
	return ORDER.map((id, index) => {
		const state: BenchmarkStepState = index < currentIndex ? "done" : index === currentIndex ? "current" : "todo";
		let detail: string | undefined;
		if (id === "run" && state === "current") detail = runDetail(input);
		if (id === "review" && state === "current") detail = "Pick a model and submit it for approval";
		if (id === "approve" && state === "current") {
			detail = input.recommendation?.status === "changes_requested" ? "Changes requested" : "Waiting for an approver";
		}
		if (id === "approve" && state === "done") detail = "Approved";
		return { id, label: LABELS[id], state, ...(detail ? { detail } : {}) };
	});
}
