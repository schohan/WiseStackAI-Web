import { FIND_ROUTES, resumeBenchmarkCandidatesHref } from "./routes";
import { formatBenchmarkCount } from "./workspace-stats";
import {
	JOURNEY_STEPS,
	type JourneyStepId,
	type ScenarioWorkspace,
	type WorkspaceBenchmark,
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

export function getBenchmarkProgress(benchmark: WorkspaceBenchmark): WorkspaceProgress {
	if (benchmark.approvedModel && benchmark.driftWatch?.enabled) {
		return progressWithJourneyLabel("monitoring");
	}
	if (benchmark.approvedModel) {
		return progressWithJourneyLabel("saved");
	}
	if (benchmark.recommendation?.status === "proposed") {
		return progressWithJourneyLabel("proposed");
	}
	if (benchmark.status === "draft") {
		if (benchmark.shortlistedModelIds && benchmark.shortlistedModelIds.length > 0) {
			return progressWithJourneyLabel("models_selected");
		}
		return progressWithJourneyLabel("discovering");
	}
	const runs = benchmark.runs ?? [];
	const hasActiveRun = runs.some(
		(r) => r.status === "running" || r.status === "queued",
	);
	const hasCompletedRun =
		runs.some((r) => r.status === "completed") ||
		benchmark.status === "completed" ||
		benchmark.status === "active";
	if (hasActiveRun || hasCompletedRun) {
		return progressWithJourneyLabel("evaluated");
	}
	if (benchmark.shortlistedModelIds && benchmark.shortlistedModelIds.length > 0) {
		return progressWithJourneyLabel("models_selected");
	}
	return progressWithJourneyLabel("discovering");
}

/** Aggregate workspace card progress from its benchmarks (best / latest meaningful stage). */
export function getWorkspaceProgress(
	_workspace: ScenarioWorkspace,
	benchmarks: WorkspaceBenchmark[] = [],
): WorkspaceProgress {
	if (benchmarks.length === 0) {
		return progressWithJourneyLabel("discovering");
	}

	const stages = benchmarks.map((e) => getBenchmarkProgress(e).stage);
	if (stages.includes("monitoring")) return progressWithJourneyLabel("monitoring");
	if (stages.includes("saved")) return progressWithJourneyLabel("saved");
	if (stages.includes("proposed")) return progressWithJourneyLabel("proposed");
	if (stages.includes("evaluated")) return progressWithJourneyLabel("evaluated");
	if (stages.includes("models_selected")) return progressWithJourneyLabel("models_selected");
	return progressWithJourneyLabel("discovering");
}

export function getWorkspaceJourneyStepId(
	workspace: ScenarioWorkspace,
	benchmarks: WorkspaceBenchmark[] = [],
): JourneyStepId {
	return PROGRESS_STAGE_TO_JOURNEY[getWorkspaceProgress(workspace, benchmarks).stage];
}

export function getWorkspaceResumeUrl(
	workspace: ScenarioWorkspace,
	benchmarks: WorkspaceBenchmark[] = [],
): string {
	if (benchmarks.length === 0) {
		return FIND_ROUTES.workspace(workspace._id);
	}

	const sorted = [...benchmarks].sort(
		(a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
	);
	const latest = sorted[0]!;

	if (latest.status === "draft") {
		return resumeBenchmarkCandidatesHref(workspace._id, latest._id);
	}

	const activeRun = (latest.runs ?? []).find(
		(r) => r.status === "running" || r.status === "queued",
	);
	if (activeRun) {
		return FIND_ROUTES.workspaceBenchmarkDetail(workspace._id, latest._id);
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
	benchmarks: WorkspaceBenchmark[] = [],
): string {
	let running = 0;
	for (const benchmark of benchmarks) {
		running += (benchmark.runs ?? []).filter(
			(r) => r.status === "running" || r.status === "queued",
		).length;
	}
	const base = formatBenchmarkCount(benchmarks.length);
	if (running > 0) {
		return `${base} · ${running} running`;
	}
	return base;
}
