/**
 * Next-step checklist for the flagship workflow
 * ("new use case to approved model in days"), derived read-only from
 * existing project data and progress stages.
 */
import { FIND_ROUTES, resumeBenchmarkCandidatesHref } from "./routes";
import { getBenchmarkProgress } from "./project-progress";
import type { ProjectBenchmark, ProjectProgressStage } from "./types";

export type ChecklistStepId =
	| "project"
	| "prompt"
	| "shortlist"
	| "dataset"
	| "evaluate"
	| "recommendation"
	| "approve_monitor";

export interface ChecklistStep {
	id: ChecklistStepId;
	label: string;
	description: string;
	done: boolean;
	/** Left out on purpose: the approved model was picked without a benchmark. */
	skipped?: boolean;
	/** Where to go to complete this step; absent when done or nothing to link. */
	href?: string;
	ctaLabel?: string;
}

export interface ProjectChecklist {
	steps: ChecklistStep[];
	completed: number;
	total: number;
	/** First step not yet done, or null when the workflow is complete. */
	next: ChecklistStep | null;
}

/** Minimal matcher shape needed — keeps this module independent of the matcher API. */
export interface ChecklistMatch {
	_id: string;
	status: string;
	archivedAt?: string;
}

const STAGE_ORDER: ProjectProgressStage[] = [
	"discovering",
	"models_selected",
	"evaluated",
	"proposed",
	"saved",
	"monitoring",
];

function stageRank(benchmark: ProjectBenchmark): number {
	return STAGE_ORDER.indexOf(getBenchmarkProgress(benchmark).stage);
}

/** Most advanced benchmark; ties broken by most recently updated. */
export function pickFocusBenchmark(
	benchmarks: ProjectBenchmark[],
): ProjectBenchmark | null {
	let best: ProjectBenchmark | null = null;
	for (const benchmark of benchmarks) {
		if (!best) {
			best = benchmark;
			continue;
		}
		const diff = stageRank(benchmark) - stageRank(best);
		if (
			diff > 0 ||
			(diff === 0 &&
				new Date(benchmark.updatedAt).getTime() > new Date(best.updatedAt).getTime())
		) {
			best = benchmark;
		}
	}
	return best;
}

function hasModels(benchmark: ProjectBenchmark): boolean {
	return (
		(benchmark.shortlistedModelIds?.length ?? 0) > 0 || (benchmark.modelIds?.length ?? 0) > 0
	);
}

export function buildProjectChecklist(
	projectId: string,
	benchmarks: ProjectBenchmark[] = [],
	matches: ChecklistMatch[] = [],
	options: { hasPinnedPrompt?: boolean } = {},
): ProjectChecklist {
	// Decisions made without a benchmark count toward deciding, never toward benchmarking.
	const realBenchmarks = benchmarks.filter((benchmark) => benchmark.kind !== "decision");
	const benchmarkSkipped = benchmarks.some(
		(benchmark) => benchmark.kind === "decision" && Boolean(benchmark.approvedModel),
	);
	const focus = pickFocusBenchmark(realBenchmarks);
	const focusStage = focus ? stageRank(focus) : -1;
	const evaluatedRank = STAGE_ORDER.indexOf("evaluated");

	const activeMatches = matches.filter((m) => !m.archivedAt);
	const shortlistDone =
		activeMatches.some((m) => m.status === "completed") || realBenchmarks.some(hasModels);
	const datasetDone = realBenchmarks.some((e) => Boolean(e.datasetId));
	const evaluateDone = realBenchmarks.some((e) => stageRank(e) >= evaluatedRank);
	const recommendationDone = benchmarks.some(
		(e) => Boolean(e.approvedModel) || e.recommendation?.status === "proposed",
	);
	const awaitingApproval =
		!benchmarks.some((e) => Boolean(e.approvedModel)) &&
		benchmarks.some((e) => e.recommendation?.status === "proposed");
	const monitorDone = benchmarks.some(
		(e) => Boolean(e.approvedModel) && Boolean(e.driftWatch?.enabled),
	);

	const newBenchmarkHref = FIND_ROUTES.projectBenchmarkNew(projectId);
	const focusDraftHref =
		focus && focus.status === "draft"
			? resumeBenchmarkCandidatesHref(projectId, focus._id)
			: newBenchmarkHref;
	const focusResultsHref =
		focus && focusStage >= evaluatedRank
			? FIND_ROUTES.projectBenchmarkResults(projectId, focus._id)
			: undefined;

	const steps: ChecklistStep[] = [
		{
			id: "project",
			label: "Create the project",
			description: "A home for this use case.",
			done: true,
		},
		{
			id: "prompt",
			label: "Set a default prompt",
			description: "The prompt your app will send. New benchmarks and Quick Compares start with it; each can pick another.",
			// A benchmark that chose its own prompt counts too: the project has one in use.
			done: options.hasPinnedPrompt === true || realBenchmarks.some((benchmark) => Boolean(benchmark.promptChoice)),
			href: FIND_ROUTES.projectPrompt(projectId),
			ctaLabel: "Set a default prompt",
		},
		{
			id: "shortlist",
			label: "Shortlist models",
			description: "Run a Quick Compare on a real prompt to get a top-N shortlist.",
			done: shortlistDone,
			href: FIND_ROUTES.projectQuickCompareNew(projectId),
			ctaLabel: "New Quick Compare",
		},
		{
			id: "dataset",
			label: "Build a golden dataset",
			description: "Generate test cases from your own documents and review them.",
			done: datasetDone,
			skipped: !datasetDone && benchmarkSkipped,
			href: focusDraftHref,
			ctaLabel: focus?.status === "draft" ? "Add dataset" : "Start benchmark",
		},
		{
			id: "evaluate",
			label: "Benchmark the shortlist",
			description: "Score the shortlisted models on your dataset.",
			done: evaluateDone,
			skipped: !evaluateDone && benchmarkSkipped,
			href: focusDraftHref,
			ctaLabel: focus?.status === "draft" ? "Continue benchmark" : "Start benchmark",
		},
		{
			id: "recommendation",
			label: "Pick a recommendation",
			description: "Choose the Performance, Budget or Balanced model and submit it for approval.",
			done: recommendationDone,
			href: focusResultsHref,
			ctaLabel: "Review results",
		},
		{
			id: "approve_monitor",
			label: "Approve and turn on drift watch",
			description: awaitingApproval
				? "Waiting for a reviewer to approve the recommended model."
				: "A reviewer approves the recommended model; then turn on drift watch.",
			done: monitorDone,
			href: focusResultsHref,
			ctaLabel: awaitingApproval ? "Review decision" : "Open decision",
		},
	];

	for (const step of steps) {
		if (!step.skipped) delete step.skipped;
		if (step.done || step.skipped) {
			delete step.href;
			delete step.ctaLabel;
		}
	}

	const completed = steps.filter((s) => s.done).length;
	return {
		steps,
		completed,
		total: steps.length,
		next: steps.find((s) => !s.done && !s.skipped) ?? null,
	};
}
