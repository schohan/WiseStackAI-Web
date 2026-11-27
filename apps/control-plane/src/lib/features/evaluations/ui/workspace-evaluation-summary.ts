import {
	EVALUATION_INTERNAL_FAILURE_MESSAGE,
	isInsufficientCreditsFailure,
} from "../workflows/runs/evaluation-failure-message";
import { FIND_ROUTES } from "../../../find/routes";
import { getEvaluationProgress } from "../../../find/workspace-progress";
import type {
	WorkspaceEvaluation,
	WorkspaceEvaluationRun,
	WorkspaceProgress,
} from "../../../find/types";

export interface WorkspaceEvaluationViewModel {
	evaluation: WorkspaceEvaluation;
	progress: WorkspaceProgress;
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
	latestRun: WorkspaceEvaluationRun | null;
	primaryActionLabel: string;
	primaryActionHref: string;
	secondaryActionLabel: string | null;
	secondaryActionHref: string | null;
	attentionLabel: string | null;
	needsAttention: boolean;
	updatedAt: string;
}

export interface WorkspaceEvaluationRunViewModel {
	run: WorkspaceEvaluationRun;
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

export interface WorkspaceEvaluationStats {
	total: number;
	drafts: number;
	running: number;
	completed: number;
	champions: number;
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

export function evaluationStatusClass(status: string): string {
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

function modelIdsFor(evaluation: WorkspaceEvaluation): string[] {
	return evaluation.shortlistedModelIds?.length
		? evaluation.shortlistedModelIds
		: (evaluation.modelIds ?? []);
}

function formatCount(count: number, singular: string, plural = `${singular}s`): string {
	return `${count} ${count === 1 ? singular : plural}`;
}

function formatRunTrigger(run: WorkspaceEvaluationRun): string {
	if (run.runTrigger === "example_copy") return "Saved example";
	if (run.runTrigger === "manual_rerun") return "Manual run";
	if (run.runTrigger === "drift" || run.triggeredByDriftAlertId) return "Drift re-evaluation";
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
export function formatRunDateLabel(run: WorkspaceEvaluationRun): string {
	if (run.completedAt) return formatRunDate(run.completedAt);
	if (run.status === "running" && run.startedAt) return formatRunDate(run.startedAt);
	if (run.startedAt) return formatRunDate(run.startedAt);
	return formatRunDate(run.createdAt);
}

function latestCompletedRun(
	runs: WorkspaceEvaluationRun[] | undefined,
): WorkspaceEvaluationRun | null {
	return runs?.find((run) => run.status === "completed") ?? null;
}

function getPrimaryAction(
	workspaceId: string,
	evaluation: WorkspaceEvaluation,
): { label: string; href: string } {
	if (evaluation.status === "archived") {
		return {
			label: "View evaluation",
			href: FIND_ROUTES.workspaceEvaluationDetail(workspaceId, evaluation._id),
		};
	}
	if (evaluation.status === "draft") {
		const activeRun = (evaluation.runs ?? []).find(
			(run) => run.status === "running" || run.status === "queued",
		);
		if (activeRun) {
			return {
				label: "View progress",
				href: FIND_ROUTES.workspaceEvaluationDetail(workspaceId, evaluation._id),
			};
		}
		const completed = latestCompletedRun(evaluation.runs);
		if (completed) {
			return {
				label: "View results",
				href: FIND_ROUTES.workspaceEvaluationRunResults(
					workspaceId,
					evaluation._id,
					completed._id,
				),
			};
		}
		return {
			label: "Continue setup",
			href: FIND_ROUTES.workspaceEvaluationNew(workspaceId, {
				evaluationId: evaluation._id,
			}),
		};
	}

	const activeRun = (evaluation.runs ?? []).find(
		(r) => r.status === "running" || r.status === "queued",
	);
	if (activeRun) {
		return {
			label: "View progress",
			href: FIND_ROUTES.workspaceEvaluationDetail(workspaceId, evaluation._id),
		};
	}

	const completed = latestCompletedRun(evaluation.runs);
	if (completed) {
		return {
			label: "View results",
			href: FIND_ROUTES.workspaceEvaluationRunResults(
				workspaceId,
				evaluation._id,
				completed._id,
			),
		};
	}

	return {
		label: "Open",
		href: FIND_ROUTES.workspaceEvaluationDetail(workspaceId, evaluation._id),
	};
}

function getSecondaryAction(
	workspaceId: string,
	evaluation: WorkspaceEvaluation,
): { label: string; href: string } | null {
	if (evaluation.status === "archived") return null;
	if (evaluation.status === "draft") {
		const activeRun = (evaluation.runs ?? []).some(
			(run) => run.status === "running" || run.status === "queued",
		);
		if (activeRun || !latestCompletedRun(evaluation.runs)) return null;
		return {
			label: "Edit setup",
			href: FIND_ROUTES.workspaceEvaluationNew(workspaceId, {
				evaluationId: evaluation._id,
			}),
		};
	}
	const activeRun = (evaluation.runs ?? []).some(
		(run) => run.status === "running" || run.status === "queued",
	);
	if (activeRun) return null;
	const canRerun =
		evaluation.datasetId &&
		modelIdsFor(evaluation).length > 0 &&
		(evaluation.defaultConfig?.metrics.length ?? 0) > 0;
	if (!canRerun) return null;
	return {
		label: "Re-run",
		href: FIND_ROUTES.workspaceEvaluationDetail(workspaceId, evaluation._id),
	};
}

function getAttentionLabel(evaluation: WorkspaceEvaluation): string | null {
	if (evaluation.status === "archived") return null;
	const modelIds = modelIdsFor(evaluation);
	const failedRun = evaluation.runs?.[0]?.status === "failed";
	if (failedRun) return "Run failed";
	const activeRun = (evaluation.runs ?? []).find(
		(r) => r.status === "running" || r.status === "queued",
	);
	if (activeRun) return "Run in progress";
	if (evaluation.status === "draft" && modelIds.length === 0) return "Needs model shortlist";
	if (evaluation.status === "draft" && !evaluation.datasetId) return "Ready for dataset";
	const completed = latestCompletedRun(evaluation.runs);
	if (completed && !evaluation.championSelection) {
		return "Review recommendation";
	}
	if ((evaluation.runs ?? []).some((r) => r.triggeredByDriftAlertId)) {
		return "Drift re-evaluation";
	}
	return null;
}

export function toRunViewModel(
	workspaceId: string,
	definitionId: string,
	run: WorkspaceEvaluationRun,
	runNumber: number,
): WorkspaceEvaluationRunViewModel {
	const resultCount = run.summary?.modelResults.length ?? 0;
	let primaryActionLabel = "View progress";
	let primaryActionHref = FIND_ROUTES.workspaceEvaluationDetail(workspaceId, definitionId);

	if (run.status === "completed") {
		primaryActionLabel = "View results";
		primaryActionHref = FIND_ROUTES.workspaceEvaluationRunResults(
			workspaceId,
			definitionId,
			run._id,
		);
	}

	const failureMessage =
		run.status === "failed"
			? run.errorMessage?.trim() || EVALUATION_INTERNAL_FAILURE_MESSAGE
			: null;

	return {
		run,
		runNumber,
		triggerLabel: formatRunTrigger(run),
		statusLabel: STATUS_LABELS[run.status] ?? run.status,
		statusClass: evaluationStatusClass(run.status),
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

export function toWorkspaceEvaluationViewModel(
	workspaceId: string,
	evaluation: WorkspaceEvaluation,
): WorkspaceEvaluationViewModel {
	const progress = getEvaluationProgress(evaluation);
	const modelIds = modelIdsFor(evaluation);
	const runs = evaluation.runs ?? [];
	const activeRunCount = runs.filter(
		(r) => r.status === "running" || r.status === "queued",
	).length;
	const latestRun = runs[0] ?? null;
	const completedRun = latestCompletedRun(runs);
	const resultCount = completedRun?.summary?.modelResults.length ?? 0;
	const recommendationCount = evaluation.recommendations?.recommendations?.length ?? 0;
	const primaryAction = getPrimaryAction(workspaceId, evaluation);
	const secondaryAction = getSecondaryAction(workspaceId, evaluation);
	const attentionLabel = getAttentionLabel(evaluation);

	let statusLabel = STATUS_LABELS[evaluation.status] ?? evaluation.status;
	if (activeRunCount > 0) {
		statusLabel = `${activeRunCount} running`;
	} else if (runs.length > 0 && evaluation.status === "active") {
		statusLabel = "Active";
	}

	return {
		evaluation,
		progress,
		statusLabel,
		statusClass: activeRunCount > 0 ? "badge--info" : evaluationStatusClass(evaluation.status),
		scenarioLabel: evaluation.scenarioId ?? "No scenario",
		modelsLabel:
			modelIds.length > 0 ? formatCount(modelIds.length, "model") : "No models selected",
		datasetLabel: evaluation.datasetId
			? `Dataset v${evaluation.datasetVersion ?? 1}`
			: evaluation.canonicalDataset
				? `Canonical dataset v${evaluation.canonicalDataset.datasetVersion}`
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
				: evaluation.recommendations?.generatedAt
					? "Report ready"
					: "No report yet",
		driftLabel: evaluation.driftWatch?.enabled
			? `Monitoring${evaluation.driftWatch.types?.length ? ` ${formatCount(evaluation.driftWatch.types.length, "signal")}` : ""}`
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
		updatedAt: evaluation.updatedAt,
	};
}

export function summarizeWorkspaceEvaluations(
	evaluations: WorkspaceEvaluation[],
): WorkspaceEvaluationStats {
	const stats: WorkspaceEvaluationStats = {
		total: evaluations.length,
		drafts: 0,
		running: 0,
		completed: 0,
		champions: 0,
		monitored: 0,
		needsAttention: 0,
	};

	for (const evaluation of evaluations) {
		if (evaluation.status === "draft") stats.drafts += 1;
		const runs = evaluation.runs ?? [];
		stats.running += runs.filter(
			(r) => r.status === "running" || r.status === "queued",
		).length;
		if (runs.some((r) => r.status === "completed")) stats.completed += 1;
		if (evaluation.championSelection) stats.champions += 1;
		if (evaluation.driftWatch?.enabled) stats.monitored += 1;
		if (getAttentionLabel(evaluation)) stats.needsAttention += 1;
	}

	return stats;
}

export function sortWorkspaceEvaluationViewModels(
	viewModels: WorkspaceEvaluationViewModel[],
): WorkspaceEvaluationViewModel[] {
	const statusWeight: Record<string, number> = {
		failed: 0,
		running: 1,
		queued: 1,
		draft: 2,
		active: 3,
		completed: 3,
		cancelled: 4,
		archived: 5,
	};
	return [...viewModels].sort((a, b) => {
		const aWeight =
			a.activeRunCount > 0
				? 1
				: (statusWeight[a.evaluation.status] ?? 5);
		const bWeight =
			b.activeRunCount > 0
				? 1
				: (statusWeight[b.evaluation.status] ?? 5);
		if (aWeight !== bWeight) return aWeight - bWeight;
		return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
	});
}
