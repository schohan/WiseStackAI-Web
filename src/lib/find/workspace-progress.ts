import { FIND_ROUTES } from "./routes";
import {
	JOURNEY_STEPS,
	type JourneyStepId,
	type ScenarioWorkspace,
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

export function getWorkspaceJourneyStepId(workspace: ScenarioWorkspace): JourneyStepId {
	return PROGRESS_STAGE_TO_JOURNEY[getWorkspaceProgress(workspace).stage];
}

export function getWorkspaceProgress(workspace: ScenarioWorkspace): WorkspaceProgress {
	if (workspace.validatedSelection && workspace.driftWatch?.enabled) {
		return progressWithJourneyLabel("monitoring");
	}
	if (workspace.validatedSelection) {
		return progressWithJourneyLabel("saved");
	}
	if (workspace.lastEvaluationId) {
		return progressWithJourneyLabel("evaluated");
	}
	if (workspace.shortlistedModelIds && workspace.shortlistedModelIds.length > 0) {
		return progressWithJourneyLabel("models_selected");
	}
	return progressWithJourneyLabel("discovering");
}

/** Best route to resume an in-progress workspace. */
export function getWorkspaceResumeUrl(workspace: ScenarioWorkspace): string {
	const progress = getWorkspaceProgress(workspace);
	if (progress.stage === "saved" || progress.stage === "monitoring") {
		return FIND_ROUTES.saved(workspace._id);
	}
	if (progress.stage === "evaluated" && workspace.lastEvaluationId) {
		return FIND_ROUTES.evaluationResults(workspace.lastEvaluationId, workspace._id);
	}
	if (progress.stage === "models_selected") {
		return FIND_ROUTES.evaluate(workspace._id, {
			scenarioId: workspace.scenarioId ?? "",
			modelIds: (workspace.shortlistedModelIds ?? []).join(","),
		});
	}
	return FIND_ROUTES.candidates(workspace._id);
}

/** One-line context for workspace cards (complements the journey stage badge). */
export function formatWorkspaceCardSummary(workspace: ScenarioWorkspace): string {
	const modelCount = workspace.shortlistedModelIds?.length ?? 0;

	if (workspace.validatedSelection) {
		const tier = workspace.validatedSelection.tier;
		if (workspace.driftWatch?.enabled) {
			return `${tier} · monitoring`;
		}
		return tier;
	}

	if (workspace.lastEvaluationId) {
		return modelCount > 0
			? `${modelCount} model${modelCount === 1 ? "" : "s"} · evaluation run`
			: "Evaluation run";
	}

	if (modelCount > 0) {
		return `${modelCount} model${modelCount === 1 ? "" : "s"} selected`;
	}

	return "No models selected";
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
			return "bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300";
	}
}
