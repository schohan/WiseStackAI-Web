import { pendingProposal } from "../../../find/pending-proposal";
import {
	BENCHMARK_INTERNAL_FAILURE_MESSAGE,
	isInsufficientCreditsFailure,
} from "../workflows/runs/benchmark-failure-message";
import { FIND_ROUTES } from "../../../find/routes";
import { getBenchmarkProgress } from "../../../find/project-progress";
import type {
	ProjectBenchmark,
	ProjectBenchmarkRun,
	ProjectProgress,
} from "../../../find/types";
import { scenarioLabel } from "../../../find/scenario-label";
import { isCurrentApproval } from "../../../find/approval-scope";

export interface ProjectBenchmarkViewModel {
	benchmark: ProjectBenchmark;
	progress: ProjectProgress;
	statusLabel: string;
	statusClass: string;
	scenarioLabel: string;
	modelsLabel: string;
	datasetLabel: string;
	resultsLabel: string;
	reportLabel: string;
	driftLabel: string;
	runCount: number;
	activeRunCount: number;
	latestRun: ProjectBenchmarkRun | null;
	primaryActionLabel: string;
	primaryActionHref: string;
	secondaryActionLabel: string | null;
	secondaryActionHref: string | null;
	attentionLabel: string | null;
	needsAttention: boolean;
	updatedAt: string;
}

export interface ProjectBenchmarkRunViewModel {
	run: ProjectBenchmarkRun;
	runNumber: number;
	triggerLabel: string;
	statusLabel: string;
	statusClass: string;
	/** Shown when the run failed. Null for every other status. */
	failureMessage: string | null;
	failureNeedsCredits: boolean;
	resultsLabel: string;
	/** When the run finished, started, or was submitted (locale-formatted). */
	dateLabel: string;
	primaryActionLabel: string;
	primaryActionHref: string;
}

export interface ProjectBenchmarkStats {
	total: number;
	drafts: number;
	running: number;
	completed: number;
	approvedModels: number;
	monitored: number;
	needsAttention: number;
}

const STATUS_LABELS: Record<string, string> = {
	draft: "Draft",
	active: "Active",
	archived: "Archived",
	queued: "Queued",
	running: "Running",
	completed: "Completed",
	failed: "Failed",
	cancelled: "Cancelled",
};

export function benchmarkStatusClass(status: string): string {
	switch (status) {
		case "completed":
		case "active":
			return "badge--success";
		case "running":
		case "queued":
			return "badge--info";
		case "failed":
			return "badge--danger";
		case "cancelled":
		case "archived":
			return "badge--neutral";
		default:
			return "badge--warning";
	}
}

function modelIdsFor(benchmark: ProjectBenchmark): string[] {
	return benchmark.shortlistedModelIds?.length
		? benchmark.shortlistedModelIds
		: (benchmark.modelIds ?? []);
}

function formatCount(count: number, singular: string, plural = `${singular}s`): string {
	return `${count} ${count === 1 ? singular : plural}`;
}

function formatRunTrigger(run: ProjectBenchmarkRun): string {
	if (run.runTrigger === "example_copy") return "Saved example";
	if (run.runTrigger === "manual_rerun") return "Manual run";
	if (run.runTrigger === "scheduled") return "Scheduled run";
	if (run.runTrigger === "drift" || run.triggeredByDriftAlertId) return "Drift re-benchmark";
	return "Initial run";
}

function formatRunDate(iso: string): string {
	return new Date(iso).toLocaleString(undefined, {
		month: "short",
		day: "numeric",
		year: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
}

/** Best timestamp for when a run completed, started, or was submitted. */
export function formatRunDateLabel(run: ProjectBenchmarkRun): string {
	if (run.completedAt) return formatRunDate(run.completedAt);
	if (run.status === "running" && run.startedAt) return formatRunDate(run.startedAt);
	if (run.startedAt) return formatRunDate(run.startedAt);
	return formatRunDate(run.createdAt);
}

function latestCompletedRun(
	runs: ProjectBenchmarkRun[] | undefined,
): ProjectBenchmarkRun | null {
	return runs?.find((run) => run.status === "completed") ?? null;
}

function getPrimaryAction(
	projectId: string,
	benchmark: ProjectBenchmark,
): { label: string; href: string } {
	if (benchmark.status === "archived") {
		return {
			label: "View benchmark",
			href: FIND_ROUTES.projectBenchmarkDetail(projectId, benchmark._id),
		};
	}
	if (benchmark.status === "draft") {
		const activeRun = (benchmark.runs ?? []).find(
			(run) => run.status === "running" || run.status === "queued",
		);
		if (activeRun) {
			return {
				label: "View progress",
				href: FIND_ROUTES.projectBenchmarkDetail(projectId, benchmark._id),
			};
		}
		const completed = latestCompletedRun(benchmark.runs);
		if (completed) {
			return {
				label: "View results",
				href: FIND_ROUTES.projectBenchmarkRunResults(
					projectId,
					benchmark._id,
					completed._id,
				),
			};
		}
		return {
			label: "Continue setup",
			href: FIND_ROUTES.projectDatasetTestNew(projectId, {
				benchmarkId: benchmark._id,
			}),
		};
	}

	const activeRun = (benchmark.runs ?? []).find(
		(r) => r.status === "running" || r.status === "queued",
	);
	if (activeRun) {
		return {
			label: "View progress",
			href: FIND_ROUTES.projectBenchmarkDetail(projectId, benchmark._id),
		};
	}

	const completed = latestCompletedRun(benchmark.runs);
	if (completed) {
		return {
			label: "View results",
			href: FIND_ROUTES.projectBenchmarkRunResults(
				projectId,
				benchmark._id,
				completed._id,
			),
		};
	}

	return {
		label: "Open",
		href: FIND_ROUTES.projectBenchmarkDetail(projectId, benchmark._id),
	};
}

function getSecondaryAction(
	projectId: string,
	benchmark: ProjectBenchmark,
): { label: string; href: string } | null {
	if (benchmark.status === "archived") return null;
	if (benchmark.status === "draft") {
		const activeRun = (benchmark.runs ?? []).some(
			(run) => run.status === "running" || run.status === "queued",
		);
		if (activeRun || !latestCompletedRun(benchmark.runs)) return null;
		return {
			label: "Edit setup",
			href: FIND_ROUTES.projectDatasetTestNew(projectId, {
				benchmarkId: benchmark._id,
			}),
		};
	}
	const activeRun = (benchmark.runs ?? []).some(
		(run) => run.status === "running" || run.status === "queued",
	);
	if (activeRun) return null;
	const canRerun =
		benchmark.datasetId &&
		modelIdsFor(benchmark).length > 0 &&
		(benchmark.defaultConfig?.metrics.length ?? 0) > 0;
	if (!canRerun) return null;
	return {
		label: "Re-run",
		href: FIND_ROUTES.projectBenchmarkDetail(projectId, benchmark._id),
	};
}

function getAttentionLabel(benchmark: ProjectBenchmark): string | null {
	if (benchmark.status === "archived") return null;
	const modelIds = modelIdsFor(benchmark);
	const failedRun = benchmark.runs?.[0]?.status === "failed";
	if (failedRun) return "Run failed";
	const activeRun = (benchmark.runs ?? []).find(
		(r) => r.status === "running" || r.status === "queued",
	);
	if (activeRun) return "Run in progress";
	if (benchmark.status === "draft" && modelIds.length === 0) return "Needs model shortlist";
	if (benchmark.status === "draft" && !benchmark.datasetId) return "Ready for dataset";
	const waiting = pendingProposal(benchmark);
	if (waiting) return waiting.proposal.status === "changes_requested" ? "Changes requested" : "Awaiting approval";
	const completed = latestCompletedRun(benchmark.runs);
	if (completed && !benchmark.approvedModel) {
		return "Review recommendation";
	}
	if ((benchmark.runs ?? []).some((r) => r.triggeredByDriftAlertId)) {
		return "Drift re-benchmark";
	}
	return null;
}

export function toRunViewModel(
	projectId: string,
	definitionId: string,
	run: ProjectBenchmarkRun,
	runNumber: number,
): ProjectBenchmarkRunViewModel {
	const resultCount = run.summary?.modelResults.length ?? 0;
	let primaryActionLabel = "View progress";
	let primaryActionHref = FIND_ROUTES.projectBenchmarkDetail(projectId, definitionId);

	if (run.status === "completed") {
		primaryActionLabel = "View results";
		primaryActionHref = FIND_ROUTES.projectBenchmarkRunResults(
			projectId,
			definitionId,
			run._id,
		);
	}

	const failureMessage =
		run.status === "failed"
			? run.errorMessage?.trim() || BENCHMARK_INTERNAL_FAILURE_MESSAGE
			: null;

	return {
		run,
		runNumber,
		triggerLabel: formatRunTrigger(run),
		statusLabel: STATUS_LABELS[run.status] ?? run.status,
		statusClass: benchmarkStatusClass(run.status),
		failureMessage,
		failureNeedsCredits: isInsufficientCreditsFailure(failureMessage),
		resultsLabel:
			run.status === "running" && run.progress
				? `${run.progress.completed}/${run.progress.total} samples`
				: run.status === "queued"
					? "Queued"
					: resultCount > 0
						? `${formatCount(resultCount, "model")} evaluated`
						: run.status === "completed"
							? "Results ready"
							: "No results yet",
		dateLabel: formatRunDateLabel(run),
		primaryActionLabel,
		primaryActionHref,
	};
}

export function toProjectBenchmarkViewModel(
	projectId: string,
	benchmark: ProjectBenchmark,
): ProjectBenchmarkViewModel {
	const progress = getBenchmarkProgress(benchmark);
	const modelIds = modelIdsFor(benchmark);
	const runs = benchmark.runs ?? [];
	const activeRunCount = runs.filter(
		(r) => r.status === "running" || r.status === "queued",
	).length;
	const latestRun = runs[0] ?? null;
	const completedRun = latestCompletedRun(runs);
	const resultCount = completedRun?.summary?.modelResults.length ?? 0;
	const recommendationCount = benchmark.recommendations?.recommendations?.length ?? 0;
	const primaryAction = getPrimaryAction(projectId, benchmark);
	const secondaryAction = getSecondaryAction(projectId, benchmark);
	const attentionLabel = getAttentionLabel(benchmark);

	let statusLabel = STATUS_LABELS[benchmark.status] ?? benchmark.status;
	if (activeRunCount > 0) {
		statusLabel = `${activeRunCount} running`;
	} else if (runs.length > 0 && benchmark.status === "active") {
		statusLabel = "Active";
	}

	return {
		benchmark,
		progress,
		statusLabel,
		statusClass: activeRunCount > 0 ? "badge--info" : benchmarkStatusClass(benchmark.status),
		scenarioLabel: scenarioLabel(benchmark.scenarioId, "No scenario"),
		modelsLabel:
			modelIds.length > 0 ? formatCount(modelIds.length, "model") : "No models selected",
		datasetLabel: benchmark.datasetId
			? `Dataset v${benchmark.datasetVersion ?? 1}`
			: benchmark.canonicalDataset
				? `Canonical dataset v${benchmark.canonicalDataset.datasetVersion}`
				: "No dataset attached",
		resultsLabel:
			activeRunCount > 0
				? `${activeRunCount} active`
				: resultCount > 0
					? `${formatCount(resultCount, "model")} evaluated`
					: runs.length > 0
						? `${runs.length} run${runs.length === 1 ? "" : "s"}`
						: "No runs yet",
		reportLabel:
			recommendationCount > 0
				? formatCount(recommendationCount, "recommendation")
				: benchmark.recommendations?.generatedAt
					? "Report ready"
					: "No report yet",
		driftLabel: benchmark.driftWatch?.enabled
			? `Monitoring${benchmark.driftWatch.types?.length ? ` ${formatCount(benchmark.driftWatch.types.length, "signal")}` : ""}`
			: runs.some((r) => r.triggeredByDriftAlertId)
				? "From drift alert"
				: "Not monitored",
		runCount: runs.length,
		activeRunCount,
		latestRun,
		primaryActionLabel: primaryAction.label,
		primaryActionHref: primaryAction.href,
		secondaryActionLabel: secondaryAction?.label ?? null,
		secondaryActionHref: secondaryAction?.href ?? null,
		attentionLabel,
		needsAttention: attentionLabel != null,
		updatedAt: benchmark.updatedAt,
	};
}

export function summarizeProjectBenchmarks(
	benchmarks: ProjectBenchmark[],
): ProjectBenchmarkStats {
	const stats: ProjectBenchmarkStats = {
		total: benchmarks.length,
		drafts: 0,
		running: 0,
		completed: 0,
		approvedModels: 0,
		monitored: 0,
		needsAttention: 0,
	};

	for (const benchmark of benchmarks) {
		if (benchmark.status === "draft") stats.drafts += 1;
		const runs = benchmark.runs ?? [];
		stats.running += runs.filter(
			(r) => r.status === "running" || r.status === "queued",
		).length;
		if (runs.some((r) => r.status === "completed")) stats.completed += 1;
		if (isCurrentApproval(benchmark.approvedModel)) stats.approvedModels += 1;
		if (benchmark.driftWatch?.enabled) stats.monitored += 1;
		if (getAttentionLabel(benchmark)) stats.needsAttention += 1;
	}

	return stats;
}

export function sortProjectBenchmarkViewModels(
	viewModels: ProjectBenchmarkViewModel[],
): ProjectBenchmarkViewModel[] {
	// Benchmarks that need the user come first: a failed latest run, a run in
	// progress, unfinished setup, then results waiting for a model decision.
	const weight = (view: ProjectBenchmarkViewModel) => {
		if (view.benchmark.status === "archived") return 5;
		if (view.benchmark.runs?.[0]?.status === "failed") return 0;
		if (view.activeRunCount > 0) return 1;
		if (view.benchmark.status === "draft") return 2;
		return view.needsAttention ? 3 : 4;
	};
	return [...viewModels].sort((a, b) => {
		const aWeight = weight(a);
		const bWeight = weight(b);
		if (aWeight !== bWeight) return aWeight - bWeight;
		return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
	});
}
