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

/** Per-scenario drift watch (mirrors preset.driftWatch). */
export interface WorkspaceDriftWatch {
	enabled: boolean;
	enabledAt?: string;
	types?: string[];
}

/** Subset of preset requirements shown on workspace UI. */
export interface WorkspaceRequirements {
	taskType: string;
	maxLatency?: { p50?: number; p95?: number; p99?: number };
	maxBudget?: { monthlyUsd?: number; perRequestUsd?: number };
	compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean };
	minContextWindow?: number;
}

/** Workspace = org preset linked to a catalog scenario. */
export interface ScenarioWorkspace {
	_id: string;
	name: string;
	description?: string;
	scenarioId?: string;
	teamId: string | null;
	requirements?: WorkspaceRequirements;
	/** Workspace model selection (API field: `shortlistedModelIds`). */
	shortlistedModelIds?: string[];
	canonicalDataset?: WorkspaceCanonicalDataset;
	lastEvaluationId?: string;
	validatedSelection?: {
		evaluationId: string;
		modelId: string;
		tier: string;
		acceptedAt: string;
	};
	driftWatch?: WorkspaceDriftWatch;
	createdAt: string;
	updatedAt: string;
}

export type WorkspaceProgressStage =
	| "discovering"
	| "models_selected"
	| "evaluated"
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
}
