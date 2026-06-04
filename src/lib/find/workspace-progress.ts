import { FIND_ROUTES, resumeEvaluationCandidatesHref } from "./routes";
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
	if (evaluation.status === "draft") {
		if (evaluation.shortlistedModelIds && evaluation.shortlistedModelIds.length > 0) {
			return progressWithJourneyLabel("models_selected");
		}
		return progressWithJourneyLabel("discovering");
	}
	if (
		evaluation.status === "completed" ||
		evaluation.status === "running" ||
		evaluation.status === "queued"
	) {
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
	const progress = getEvaluationProgress(latest);

	if (latest.status === "draft") {
		return resumeEvaluationCandidatesHref(workspace._id, latest._id);
	}
	if (progress.stage === "saved" || progress.stage === "monitoring") {
		return FIND_ROUTES.evaluationResults(latest._id, workspace._id);
	}
	if (progress.stage === "evaluated" && latest.status === "completed") {
		return FIND_ROUTES.evaluationResults(latest._id, workspace._id);
	}
	const hasModels = (latest.shortlistedModelIds?.length ?? 0) > 0;
	if (
		hasModels &&
		(progress.stage === "models_selected" ||
			(progress.stage === "evaluated" && latest.status !== "completed"))
	) {
		return FIND_ROUTES.evaluate(workspace._id, {
			evaluationId: latest._id,
			scenarioId: latest.scenarioId ?? "",
			modelIds: (latest.shortlistedModelIds ?? []).join(","),
		});
	}
	return FIND_ROUTES.workspace(workspace._id);
}

export function progressStageClass(stage: WorkspaceProgressStage): string {
	switch (stage) {
		case "monitoring":
			return "badge--success";
		case "saved":
			return "badge--success";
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
	if (evaluations.length === 0) {
		return "No evaluations yet";
	}

	const withChampion = evaluations.filter((e) => e.championSelection);
	if (withChampion.length > 0) {
		const monitoring = withChampion.some((e) => e.driftWatch?.enabled);
		const tier = withChampion[0]!.championSelection!.tier;
		return monitoring ? `${tier} · monitoring` : `${withChampion.length} champion${withChampion.length === 1 ? "" : "s"}`;
	}

	const running = evaluations.filter(
		(e) => e.status === "running" || e.status === "queued",
	).length;
	if (running > 0) {
		return `${evaluations.length} evaluation${evaluations.length === 1 ? "" : "s"} · ${running} running`;
	}

	return `${evaluations.length} evaluation${evaluations.length === 1 ? "" : "s"}`;
}
