import { FIND_ROUTES, resumeEvaluationCandidatesHref } from "./routes";
import { formatEvaluationCount } from "./workspace-stats";
import {
	JOURNEY_STEPS,
	type JourneyStepId,
	type ScenarioWorkspace,
	type WorkspaceEvaluation,
	type WorkspaceProgress,
	type WorkspaceProgressStage,
} from "./types";

/** Maps internal progress to the journey step label shown in cards and badges. */
const PROGRESS_STAGE_TO_JOURNEY: Record<WorkspaceProgressStage, JourneyStepId> = {
	discovering: "candidates",
	models_selected: "evaluate",
	evaluated: "results",
	proposed: "results",
	saved: "saved",
	monitoring: "saved",
};

function progressWithJourneyLabel(
	stage: WorkspaceProgressStage,
): WorkspaceProgress {
	const journeyStepId = PROGRESS_STAGE_TO_JOURNEY[stage];
	const stepIndex = JOURNEY_STEPS.findIndex((step) => step.id === journeyStepId) + 1;
	const label = JOURNEY_STEPS.find((step) => step.id === journeyStepId)?.label ?? journeyStepId;
	return { stage, label, stepIndex };
}

export function getEvaluationProgress(evaluation: WorkspaceEvaluation): WorkspaceProgress {
	if (evaluation.championSelection && evaluation.driftWatch?.enabled) {
		return progressWithJourneyLabel("monitoring");
	}
	if (evaluation.championSelection) {
		return progressWithJourneyLabel("saved");
	}
	if (evaluation.championProposal?.status === "proposed") {
		return progressWithJourneyLabel("proposed");
	}
	if (evaluation.status === "draft") {
		if (evaluation.shortlistedModelIds && evaluation.shortlistedModelIds.length > 0) {
			return progressWithJourneyLabel("models_selected");
		}
		return progressWithJourneyLabel("discovering");
	}
	const runs = evaluation.runs ?? [];
	const hasActiveRun = runs.some(
		(r) => r.status === "running" || r.status === "queued",
	);
	const hasCompletedRun =
		runs.some((r) => r.status === "completed") ||
		evaluation.status === "completed" ||
		evaluation.status === "active";
	if (hasActiveRun || hasCompletedRun) {
		return progressWithJourneyLabel("evaluated");
	}
	if (evaluation.shortlistedModelIds && evaluation.shortlistedModelIds.length > 0) {
		return progressWithJourneyLabel("models_selected");
	}
	return progressWithJourneyLabel("discovering");
}

/** Aggregate workspace card progress from its evaluations (best / latest meaningful stage). */
export function getWorkspaceProgress(
	_workspace: ScenarioWorkspace,
	evaluations: WorkspaceEvaluation[] = [],
): WorkspaceProgress {
	if (evaluations.length === 0) {
		return progressWithJourneyLabel("discovering");
	}

	const stages = evaluations.map((e) => getEvaluationProgress(e).stage);
	if (stages.includes("monitoring")) return progressWithJourneyLabel("monitoring");
	if (stages.includes("saved")) return progressWithJourneyLabel("saved");
	if (stages.includes("proposed")) return progressWithJourneyLabel("proposed");
	if (stages.includes("evaluated")) return progressWithJourneyLabel("evaluated");
	if (stages.includes("models_selected")) return progressWithJourneyLabel("models_selected");
	return progressWithJourneyLabel("discovering");
}

export function getWorkspaceJourneyStepId(
	workspace: ScenarioWorkspace,
	evaluations: WorkspaceEvaluation[] = [],
): JourneyStepId {
	return PROGRESS_STAGE_TO_JOURNEY[getWorkspaceProgress(workspace, evaluations).stage];
}

export function getWorkspaceResumeUrl(
	workspace: ScenarioWorkspace,
	evaluations: WorkspaceEvaluation[] = [],
): string {
	if (evaluations.length === 0) {
		return FIND_ROUTES.workspace(workspace._id);
	}

	const sorted = [...evaluations].sort(
		(a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
	);
	const latest = sorted[0]!;

	if (latest.status === "draft") {
		return resumeEvaluationCandidatesHref(workspace._id, latest._id);
	}

	const activeRun = (latest.runs ?? []).find(
		(r) => r.status === "running" || r.status === "queued",
	);
	if (activeRun) {
		return FIND_ROUTES.workspaceEvaluationDetail(workspace._id, latest._id);
	}

	return FIND_ROUTES.workspace(workspace._id);
}

export function progressStageClass(stage: WorkspaceProgressStage): string {
	switch (stage) {
		case "monitoring":
			return "badge--success";
		case "saved":
			return "badge--success";
		case "proposed":
			return "badge--warning";
		case "evaluated":
			return "badge--info";
		case "models_selected":
			return "badge--warning";
		default:
			return "badge--neutral";
	}
}

export function formatWorkspaceCardSummary(
	_workspace: ScenarioWorkspace,
	evaluations: WorkspaceEvaluation[] = [],
): string {
	let running = 0;
	for (const evaluation of evaluations) {
		running += (evaluation.runs ?? []).filter(
			(r) => r.status === "running" || r.status === "queued",
		).length;
	}
	const base = formatEvaluationCount(evaluations.length);
	if (running > 0) {
		return `${base} · ${running} running`;
	}
	return base;
}
