import { FIND_ROUTES } from "./routes";
import type { ScenarioWorkspace, WorkspaceProgress, WorkspaceProgressStage } from "./types";

export function getWorkspaceProgress(workspace: ScenarioWorkspace): WorkspaceProgress {
	if (workspace.validatedSelection && workspace.driftWatch?.enabled) {
		return { stage: "monitoring", label: "Monitoring", stepIndex: 5 };
	}
	if (workspace.validatedSelection) {
		return { stage: "saved", label: "Saved model", stepIndex: 4 };
	}
	if (workspace.lastEvaluationId) {
		return { stage: "evaluated", label: "Evaluated", stepIndex: 3 };
	}
	if (workspace.shortlistedModelIds && workspace.shortlistedModelIds.length > 0) {
		return { stage: "models_selected", label: "Models selected", stepIndex: 2 };
	}
	return { stage: "discovering", label: "Discovering", stepIndex: 1 };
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
