/**
 * What a project card on the Projects page shows: what the project holds, what is happening now, and at
 * most one hint for the simplest next thing (compare models, then choose one). No required journey.
 */
import { pendingProposal } from "./pending-proposal";
import { FIND_ROUTES } from "./routes";
import { isArchivedProject } from "./project-stats";
import type { Project, ProjectBenchmark } from "./types";

/** Quick Compare counts for one project (see `fetchQuickCompareSummaries`). */
export interface ProjectCardQuickCompares {
	total: number;
	completed: number;
	running: number;
	/** Comparisons with a model chosen. */
	withChoice: number;
	lastUpdatedAt: string;
}

export type ProjectCardTone = "neutral" | "info" | "warning" | "success";

export interface ProjectCardView {
	status: { label: string; tone: ProjectCardTone };
	/** The simplest useful next step, or null when there is nothing obvious to suggest. */
	hint: { label: string; href: string } | null;
	comparisonCount: number;
	/** Comparisons with a model chosen. */
	choiceCount: number;
	/** Real benchmarks; a decision made without one is not counted. */
	benchmarkCount: number;
	/** Approved models with drift watch on. */
	watchCount: number;
	/** Quick Compares and benchmark runs queued or running now. */
	runningCount: number;
	/** Current approved model's name, or null. */
	approvedModel: string | null;
	driftWatchOn: boolean;
	ownerLabel: string | null;
	/** Latest change to the project or anything in it. */
	lastActivityAt: string;
}

function isActiveStatus(status: string): boolean {
	return status === "queued" || status === "running";
}

function latest(...isoDates: (string | undefined)[]): string {
	let best = "";
	let bestTime = -Infinity;
	for (const iso of isoDates) {
		if (!iso) continue;
		const time = Date.parse(iso);
		if (!Number.isNaN(time) && time > bestTime) {
			best = iso;
			bestTime = time;
		}
	}
	return best;
}

/** A display name from any run that tested the model, else the id's last segment. */
function modelName(modelId: string, benchmarks: ProjectBenchmark[]): string {
	for (const benchmark of benchmarks) {
		for (const run of benchmark.runs ?? []) {
			const snapshot = run.modelSnapshots?.find((model) => model.modelId === modelId);
			if (snapshot?.displayName) return snapshot.displayName;
		}
	}
	return modelId.split("/").pop() || modelId;
}

export function buildProjectCardView(
	project: Project,
	benchmarks: ProjectBenchmark[] = [],
	quickCompares: ProjectCardQuickCompares | null = null,
): ProjectCardView {
	const realBenchmarks = benchmarks.filter((benchmark) => benchmark.kind !== "decision");
	const runningRuns = realBenchmarks.reduce(
		(count, benchmark) => count + (benchmark.runs ?? []).filter((run) => isActiveStatus(run.status)).length,
		0,
	);
	const runningCount = runningRuns + (quickCompares?.running ?? 0);

	const approved = benchmarks
		.filter((benchmark) => benchmark.approvedModel && !benchmark.approvedModel.supersededAt)
		.sort(
			(a, b) =>
				Date.parse(b.approvedModel!.acceptedAt) - Date.parse(a.approvedModel!.acceptedAt),
		)[0];
	const awaitingApproval =
		!approved && benchmarks.some((benchmark) => pendingProposal(benchmark) !== null);
	const driftWatchOn = Boolean(approved?.driftWatch?.enabled);
	const comparisonCount = quickCompares?.total ?? 0;
	const choiceCount = quickCompares?.withChoice ?? 0;
	const watchCount = benchmarks.filter(
		(benchmark) => benchmark.approvedModel && !benchmark.approvedModel.supersededAt && benchmark.driftWatch?.enabled,
	).length;

	let status: ProjectCardView["status"];
	if (isArchivedProject(project)) status = { label: "Archived", tone: "neutral" };
	else if (runningCount > 0) status = { label: "Running", tone: "info" };
	else if (awaitingApproval) status = { label: "Awaiting approval", tone: "warning" };
	else if (approved && driftWatchOn) status = { label: "Watching", tone: "success" };
	else if (approved) status = { label: "Approved", tone: "success" };
	else if (comparisonCount === 0 && realBenchmarks.length === 0) status = { label: "Not started", tone: "neutral" };
	else status = { label: "In progress", tone: "info" };

	let hint: ProjectCardView["hint"] = null;
	if (!isArchivedProject(project)) {
		if (comparisonCount === 0 && realBenchmarks.length === 0) {
			hint = { label: "Compare models", href: FIND_ROUTES.projectQuickCompareNew(project._id) };
		} else if (choiceCount === 0 && (quickCompares?.completed ?? 0) > 0) {
			hint = { label: "Choose a model", href: FIND_ROUTES.project(project._id) };
		}
	}

	return {
		status,
		hint,
		comparisonCount,
		choiceCount,
		benchmarkCount: realBenchmarks.length,
		watchCount,
		runningCount,
		approvedModel: approved ? modelName(approved.approvedModel!.modelId, benchmarks) : null,
		driftWatchOn,
		ownerLabel:
			project.owner?.name?.trim() ||
			project.owner?.email?.trim() ||
			project.creator?.name?.trim() ||
			project.creator?.email?.trim() ||
			null,
		lastActivityAt:
			latest(
				project.updatedAt,
				quickCompares?.lastUpdatedAt,
				...benchmarks.map((benchmark) => benchmark.updatedAt),
			) || project.updatedAt,
	};
}
