/** Shared types for the progressive model-selection journey (Find models). */

export type JourneyStepId =
	| "scenario"
	| "candidates"
	| "evaluate"
	| "results"
	| "saved";

export interface JourneyStep {
	id: JourneyStepId;
	label: string;
	/** Route segment under `/app/workspaces/[workspaceId]`; scenario step uses `/app/workspaces/new`. */
	path: string;
}

export const JOURNEY_STEPS: JourneyStep[] = [
	{ id: "scenario", label: "Scenario", path: "new" },
	{ id: "candidates", label: "Models", path: "candidates" },
	{ id: "evaluate", label: "Evaluate", path: "evaluate" },
	{ id: "results", label: "Results", path: "results" },
	{ id: "saved", label: "Saved", path: "saved" },
];

/** Catalog evaluation scenario (API shape). */
export interface EvaluationScenarioSummary {
	id: string;
	title: string;
	category: string;
	description: string;
	enterpriseFunctions: string[];
	inputType: string[];
	outputType: string[];
	evalMetrics: string[];
	goldenDatasetRequirements?: string;
	recommended?: boolean;
	typicalUseCases: string[];
}

/** Golden dataset linked to a workspace for validation runs. */
export interface WorkspaceCanonicalDataset {
	datasetId: string;
	datasetVersion: number;
}

export type WorkspaceChampionProposalStatus = "proposed" | "approved" | "rejected";

/** A model decision waiting for (or past) review. Mirrors EvaluationChampionProposal. */
export interface WorkspaceChampionProposal {
	modelId: string;
	tier: string;
	status: WorkspaceChampionProposalStatus;
	proposedAt: string;
	proposedBy: string;
	reason?: string;
	reviewedAt?: string;
	reviewedBy?: string;
	reviewNote?: string;
}

/** Per-scenario drift watch (mirrors preset.driftWatch). */
export interface WorkspaceDriftWatch {
	enabled: boolean;
	enabledAt?: string;
	types?: string[];
}

export interface WorkspaceEvaluationProgress {
	completed: number;
	total: number;
}

export interface WorkspaceEvaluationModelResult {
	modelId: string;
	scores: Record<string, number>;
	rank: number;
	selfJudged?: boolean;
}

export interface WorkspaceEvaluationSummary {
	modelResults: WorkspaceEvaluationModelResult[];
}

export interface WorkspaceEvaluationRecommendations {
	selectedTier?: string;
	generatedAt?: string;
	recommendations?: unknown[];
}

/** Subset of preset requirements shown on workspace UI. */
export interface WorkspaceRequirements {
	taskType: string;
	maxLatency?: { p50?: number; p95?: number; p99?: number };
	maxBudget?: { monthlyUsd?: number; perRequestUsd?: number };
	compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean };
	minContextWindow?: number;
}

/** Workspace = org project container (preset with presetKind workspace). */
export interface ScenarioWorkspace {
	_id: string;
	name: string;
	description?: string;
	presetKind: "workspace" | "requirements_profile";
	teamId: string | null;
	visibility: "private" | "team" | "org";
	createdBy: string;
	/** Person who created the workspace. Present when their profile can be resolved. */
	creator?: {
		name: string | null;
		email: string | null;
	};
	/** Lifecycle status; absent is treated as "active". */
	status?: "active" | "archived";
	createdAt: string;
	updatedAt: string;
}

/** Evaluation summary for workspace overview / lists. */
export interface WorkspaceEvaluationRun {
	_id: string;
	status: string;
	datasetId?: string;
	datasetVersion?: number;
	modelSnapshots?: { modelId: string; displayName: string }[];
	championSelection?: WorkspaceEvaluation["championSelection"];
	/** User-facing reason when status is failed. */
	errorMessage?: string;
	runTrigger?: string;
	progress?: WorkspaceEvaluationProgress;
	summary?: WorkspaceEvaluationSummary;
	startedAt?: string;
	completedAt?: string;
	triggeredByDriftAlertId?: string;
	createdAt: string;
	updatedAt: string;
}

/** Evaluation summary for workspace overview / lists. */
export interface WorkspaceEvaluation {
	sourceMatch?: import("../features/evaluations/workflows/runs/evaluation.schema").EvaluationSourceMatch;
	_id: string;
	name: string;
	description?: string;
	kind?: "definition" | "run";
	definitionId?: string;
	scenarioId?: string;
	status: string;
	shortlistedModelIds?: string[];
	modelIds?: string[];
	datasetId?: string;
	datasetVersion?: number;
	copiedFrom?: { evaluationId: string; name: string; runId?: string; runNumber?: number };
	defaultConfig?: {
		metrics: string[];
		runsPerSample: number;
		inferenceSettings?: Record<string, unknown>;
		temperature?: number;
		seed?: number;
		concurrency?: number;
		budget?: { maxCostUsd?: number; maxTokens?: number };
		timeoutSeconds?: number;
		maxRetries?: number;
		parameters?: Record<string, unknown>;
		judge?: { modelId: string; temperature?: number; seed?: number; promptTemplateId?: string };
	};
	progress?: WorkspaceEvaluationProgress;
	summary?: WorkspaceEvaluationSummary;
	recommendations?: WorkspaceEvaluationRecommendations;
	championSelection?: {
		modelId: string;
		tier: string;
		acceptedAt: string;
	};
	/** Latest model decision submitted for approval. */
	championProposal?: WorkspaceChampionProposal;
	driftWatch?: WorkspaceDriftWatch;
	canonicalDataset?: WorkspaceCanonicalDataset;
	triggeredByDriftAlertId?: string;
	runs?: WorkspaceEvaluationRun[];
	/** Person who created the evaluation, when their profile can be resolved. */
	creator?: {
		name: string | null;
		email: string | null;
	} | null;
	createdAt: string;
	updatedAt: string;
}

export type WorkspaceProgressStage =
	| "discovering"
	| "models_selected"
	| "evaluated"
	| "proposed"
	| "saved"
	| "monitoring";

export interface WorkspaceProgress {
	stage: WorkspaceProgressStage;
	label: string;
	stepIndex: number;
}

export interface PresetMatchResult {
	modelId: string;
	modelName: string;
	providerName: string;
	fitScore: number;
	criteriaMet: Record<string, boolean>;
	pricing: { input1kTokens: number; output1kTokens: number; currency: string };
	contextWindow: number;
	/** Present when the row came from a collection entry that has an inference id. */
	inferenceId?: string;
}
