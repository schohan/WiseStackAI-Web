/**
 * What a project card on the Projects page shows. Progress comes from the same checklist as the project
 * page, so the card and the page never disagree.
 */
import { buildProjectChecklist, type ChecklistMatch } from "./project-checklist";
import { isArchivedProject } from "./project-stats";
import type { Project, ProjectBenchmark } from "./types";

/** Quick Compare counts for one project (see `fetchQuickCompareSummaries`). */
export interface ProjectCardQuickCompares {
	total: number;
	completed: number;
	running: number;
	lastUpdatedAt: string;
}

export type ProjectCardTone = "neutral" | "info" | "warning" | "success";

export interface ProjectCardView {
	status: { label: string; tone: ProjectCardTone };
	progress: {
		completed: number;
		total: number;
		/** 0–100, rounded. */
		percent: number;
		/** Label of the first step not done; null when every step is done. */
		nextLabel: string | null;
		nextHref: string | null;
	};
	quickCompareCount: number;
	/** Real benchmarks; a decision made without one is not counted. */
	benchmarkCount: number;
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
	// The checklist only asks whether some Quick Compare completed.
	const matches: ChecklistMatch[] =
		quickCompares && quickCompares.completed > 0 ? [{ _id: "summary", status: "completed" }] : [];
	const checklist = buildProjectChecklist(project._id, benchmarks, matches, {
		hasPinnedPrompt: Boolean(project.pinnedPrompt),
	});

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
		!approved && benchmarks.some((benchmark) => benchmark.recommendation?.status === "proposed");
	const driftWatchOn = Boolean(approved?.driftWatch?.enabled);
	const quickCompareCount = quickCompares?.total ?? 0;

	let status: ProjectCardView["status"];
	if (isArchivedProject(project)) status = { label: "Archived", tone: "neutral" };
	else if (runningCount > 0) status = { label: "Running", tone: "info" };
	else if (awaitingApproval) status = { label: "Awaiting approval", tone: "warning" };
	else if (approved && driftWatchOn) status = { label: "Monitoring", tone: "success" };
	else if (approved) status = { label: "Approved", tone: "success" };
	else if (quickCompareCount === 0 && realBenchmarks.length === 0) status = { label: "Not started", tone: "neutral" };
	else status = { label: "In progress", tone: "info" };

	return {
		status,
		progress: {
			completed: checklist.completed,
			total: checklist.total,
			percent: checklist.total > 0 ? Math.round((checklist.completed / checklist.total) * 100) : 0,
			nextLabel: checklist.next?.label ?? null,
			nextHref: checklist.next?.href ?? null,
		},
		quickCompareCount,
		benchmarkCount: realBenchmarks.length,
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
