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
	/** Route segment under `/app/find/[workspaceId]`; hub uses `/app/find/new` for scenario. */
	path: string;
}

export const JOURNEY_STEPS: JourneyStep[] = [
	{ id: "scenario", label: "Scenario", path: "new" },
	{ id: "candidates", label: "Candidates", path: "candidates" },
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

/** Workspace = org preset linked to a catalog scenario. */
export interface ScenarioWorkspace {
	_id: string;
	name: string;
	description?: string;
	scenarioId?: string;
	teamId: string | null;
	shortlistedModelIds?: string[];
	canonicalDataset?: WorkspaceCanonicalDataset;
	lastEvaluationId?: string;
	validatedSelection?: {
		evaluationId: string;
		modelId: string;
		tier: string;
		acceptedAt: string;
	};
	createdAt: string;
	updatedAt: string;
}

export type WorkspaceProgressStage =
	| "discovering"
	| "shortlisted"
	| "evaluated"
	| "saved";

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
