/**
 * Next-step checklist for the flagship workflow
 * ("new use case to approved model in days"), derived read-only from
 * existing workspace data and progress stages.
 */
import { FIND_ROUTES, resumeEvaluationCandidatesHref } from "./routes";
import { getEvaluationProgress } from "./workspace-progress";
import type { WorkspaceEvaluation, WorkspaceProgressStage } from "./types";

export type ChecklistStepId =
	| "workspace"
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
	/** Where to go to complete this step; absent when done or nothing to link. */
	href?: string;
	ctaLabel?: string;
}

export interface WorkspaceChecklist {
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

const STAGE_ORDER: WorkspaceProgressStage[] = [
	"discovering",
	"models_selected",
	"evaluated",
	"proposed",
	"saved",
	"monitoring",
];

function stageRank(evaluation: WorkspaceEvaluation): number {
	return STAGE_ORDER.indexOf(getEvaluationProgress(evaluation).stage);
}

/** Most advanced evaluation; ties broken by most recently updated. */
export function pickFocusEvaluation(
	evaluations: WorkspaceEvaluation[],
): WorkspaceEvaluation | null {
	let best: WorkspaceEvaluation | null = null;
	for (const evaluation of evaluations) {
		if (!best) {
			best = evaluation;
			continue;
		}
		const diff = stageRank(evaluation) - stageRank(best);
		if (
			diff > 0 ||
			(diff === 0 &&
				new Date(evaluation.updatedAt).getTime() > new Date(best.updatedAt).getTime())
		) {
			best = evaluation;
		}
	}
	return best;
}

function hasModels(evaluation: WorkspaceEvaluation): boolean {
	return (
		(evaluation.shortlistedModelIds?.length ?? 0) > 0 || (evaluation.modelIds?.length ?? 0) > 0
	);
}

export function buildWorkspaceChecklist(
	workspaceId: string,
	evaluations: WorkspaceEvaluation[] = [],
	matches: ChecklistMatch[] = [],
): WorkspaceChecklist {
	const focus = pickFocusEvaluation(evaluations);
	const focusStage = focus ? stageRank(focus) : -1;
	const evaluatedRank = STAGE_ORDER.indexOf("evaluated");

	const activeMatches = matches.filter((m) => !m.archivedAt);
	const shortlistDone =
		activeMatches.some((m) => m.status === "completed") || evaluations.some(hasModels);
	const datasetDone = evaluations.some((e) => Boolean(e.datasetId));
	const evaluateDone = evaluations.some((e) => stageRank(e) >= evaluatedRank);
	const recommendationDone = evaluations.some(
		(e) => Boolean(e.championSelection) || e.championProposal?.status === "proposed",
	);
	const awaitingApproval =
		!evaluations.some((e) => Boolean(e.championSelection)) &&
		evaluations.some((e) => e.championProposal?.status === "proposed");
	const monitorDone = evaluations.some(
		(e) => Boolean(e.championSelection) && Boolean(e.driftWatch?.enabled),
	);

	const newEvaluationHref = FIND_ROUTES.workspaceEvaluationNew(workspaceId);
	const focusDraftHref =
		focus && focus.status === "draft"
			? resumeEvaluationCandidatesHref(workspaceId, focus._id)
			: newEvaluationHref;
	const focusResultsHref =
		focus && focusStage >= evaluatedRank
			? FIND_ROUTES.workspaceEvaluationResults(workspaceId, focus._id)
			: undefined;

	const steps: ChecklistStep[] = [
		{
			id: "workspace",
			label: "Create the workspace",
			description: "A home for this use case.",
			done: true,
		},
		{
			id: "shortlist",
			label: "Shortlist models",
			description: "Run Model Matcher on a real prompt to get a top-N shortlist.",
			done: shortlistDone,
			href: FIND_ROUTES.workspaceModelMatcherNew(workspaceId),
			ctaLabel: "New match",
		},
		{
			id: "dataset",
			label: "Build a golden dataset",
			description: "Generate test cases from your own documents and review them.",
			done: datasetDone,
			href: focusDraftHref,
			ctaLabel: focus?.status === "draft" ? "Add dataset" : "Start evaluation",
		},
		{
			id: "evaluate",
			label: "Evaluate the shortlist",
			description: "Score the shortlisted models on your dataset.",
			done: evaluateDone,
			href: focusDraftHref,
			ctaLabel: focus?.status === "draft" ? "Continue evaluation" : "Start evaluation",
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
				? "Waiting for a reviewer to approve the proposed model."
				: "A reviewer approves the chosen model; then turn on drift watch.",
			done: monitorDone,
			href: focusResultsHref,
			ctaLabel: awaitingApproval ? "Review decision" : "Open decision",
		},
	];

	for (const step of steps) {
		if (step.done) {
			delete step.href;
			delete step.ctaLabel;
		}
	}

	const completed = steps.filter((s) => s.done).length;
	return {
		steps,
		completed,
		total: steps.length,
		next: steps.find((s) => !s.done) ?? null,
	};
}
