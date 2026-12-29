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
	/** Route segment under `/app/projects/[projectId]`; scenario step uses `/app/projects/new`. */
	path: string;
}

export const JOURNEY_STEPS: JourneyStep[] = [
	{ id: "scenario", label: "Scenario", path: "new" },
	{ id: "candidates", label: "Models", path: "candidates" },
	{ id: "evaluate", label: "Evaluate", path: "evaluate" },
	{ id: "results", label: "Results", path: "results" },
	{ id: "saved", label: "Saved", path: "saved" },
];

/** Catalog benchmark scenario (API shape). */
export interface BenchmarkScenarioSummary {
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
	discovery?: { categoryId: string; taskId?: string };
	datasetTaskTypes?: string[];
	/** False when benchmark runs can't call these models yet. */
	runsSupported?: boolean;
}

/** Golden dataset linked to a project for validation runs. */
export interface ProjectCanonicalDataset {
	datasetId: string;
	datasetVersion: number;
}

export type ProjectRecommendationStatus = "proposed" | "approved" | "rejected" | "changes_requested" | "withdrawn";

/** A model decision waiting for (or past) review. Mirrors BenchmarkRecommendation. */
export interface ProjectRecommendation {
	modelId: string;
	tier: string;
	status: ProjectRecommendationStatus;
	proposedAt: string;
	proposedBy: string;
	reason?: string;
	reviewedAt?: string;
	reviewedBy?: string;
	reviewNote?: string;
	withoutBenchmark?: ProjectDecisionWithoutBenchmark;
}

/** The person who chose the model also approved it. */
export function isSelfApproved(decision: ProjectRecommendation | undefined): boolean {
	return decision?.status === "approved" && decision.reviewedBy === decision.proposedBy;
}

/** A decision made without a benchmark: the written reason and the Quick Compare it came from. */
export interface ProjectDecisionWithoutBenchmark {
	reason: string;
	quickCompareId: string;
	modelName: string;
}

/** Per-scenario drift watch (mirrors project.driftWatch). */
export interface ProjectDriftWatch {
	enabled: boolean;
	enabledAt?: string;
	types?: string[];
}

export interface ProjectBenchmarkProgress {
	completed: number;
	total: number;
}

export interface ProjectBenchmarkModelResult {
	modelId: string;
	scores: Record<string, number>;
	rank: number;
	selfJudged?: boolean;
}

export interface ProjectBenchmarkSummary {
	modelResults: ProjectBenchmarkModelResult[];
}

export interface ProjectBenchmarkRecommendations {
	selectedTier?: string;
	generatedAt?: string;
	recommendations?: unknown[];
}

/** A project: the container for benchmarks, Quick Compares, datasets and prompts. */
export interface Project {
	_id: string;
	name: string;
	description?: string;
	teamId: string | null;
	/** Name of the project's own team. Set when one project is loaded. */
	teamName?: string;
	visibility: "private" | "team" | "org";
	createdBy: string;
	/** Person who created the project. Present when their profile can be resolved. */
	creator?: {
		name: string | null;
		email: string | null;
	};
	/** Who answers for the project (its creator until transferred). */
	ownerId?: string;
	owner?: {
		name: string | null;
		email: string | null;
	};
	/** Lifecycle status; absent is treated as "active". */
	status?: "active" | "archived";
	createdAt: string;
	updatedAt: string;
	/** Prompt version every Quick Compare and benchmark run here uses. */
	pinnedPrompt?: {
		templateId: string;
		version: number;
		pinnedAt: string;
		pinnedBy: string;
	};
	/** Compliance the project's models must meet (model filter layer 2). Absent means none. */
	compliance?: ProjectCompliance;
}

export interface ProjectCompliance {
	hipaa?: boolean;
	gdpr?: boolean;
	soc2?: boolean;
	dataResidency?: string[];
}

/** Benchmark summary for project overview / lists. */
export interface ProjectBenchmarkRun {
	_id: string;
	status: string;
	datasetId?: string;
	datasetVersion?: number;
	modelSnapshots?: { modelId: string; displayName: string }[];
	approvedModel?: ProjectBenchmark["approvedModel"];
	/** Model submitted for approval from this run's results. It stays here; only an approval is copied to the benchmark. */
	recommendation?: ProjectRecommendation;
	/** Project prompt version this run sent. */
	promptSnapshot?: { templateId: string; version: number; name: string };
	/** User-facing reason when status is failed. */
	errorMessage?: string;
	runTrigger?: string;
	progress?: ProjectBenchmarkProgress;
	summary?: ProjectBenchmarkSummary;
	startedAt?: string;
	completedAt?: string;
	triggeredByDriftAlertId?: string;
	createdAt: string;
	updatedAt: string;
}

/** Benchmark summary for project overview / lists. */
export interface ProjectBenchmark {
	sourceMatch?: import("../features/benchmarks/workflows/runs/benchmark.schema").BenchmarkSourceMatch;
	_id: string;
	name: string;
	description?: string;
	kind?: "definition" | "run" | "decision";
	definitionId?: string;
	scenarioId?: string;
	/** Limits a model must meet to be recommended. */
	requirements?: BenchmarkLimits;
	status: string;
	shortlistedModelIds?: string[];
	modelIds?: string[];
	datasetId?: string;
	datasetVersion?: number;
	copiedFrom?: { benchmarkId: string; name: string; runId?: string; runNumber?: number };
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
		caseLimit?: number;
		parameters?: Record<string, unknown>;
		judge?: { modelId: string; temperature?: number; seed?: number; promptTemplateId?: string };
	};
	progress?: ProjectBenchmarkProgress;
	summary?: ProjectBenchmarkSummary;
	recommendations?: ProjectBenchmarkRecommendations;
	approvedModel?: {
		modelId: string;
		tier: string;
		acceptedAt: string;
		/** When an approver approved it; absent when it was accepted without a review. */
		approvedAt?: string;
		/** Prompt version the approved run used. */
		prompt?: { templateId: string; version: number };
		withoutBenchmark?: ProjectDecisionWithoutBenchmark;
		/** Set when a later approval for the same scenario in this project replaced this one. */
		supersededAt?: string;
		supersededBy?: { benchmarkId: string; modelId: string };
	};
	/** Latest model decision submitted for approval. */
	recommendation?: ProjectRecommendation;
	/** Prompt every run of this benchmark sends. Null = no prompt; absent on records from before the choice existed. */
	promptChoice?: { templateId: string; version: number } | null;
	/** Set while hidden from the active list. */
	archivedAt?: string;
	driftWatch?: ProjectDriftWatch;
	canonicalDataset?: ProjectCanonicalDataset;
	triggeredByDriftAlertId?: string;
	runs?: ProjectBenchmarkRun[];
	/** Person who created the benchmark, when their profile can be resolved. */
	creator?: {
		name: string | null;
		email: string | null;
	} | null;
	createdAt: string;
	updatedAt: string;
}

export type ProjectProgressStage =
	| "discovering"
	| "models_selected"
	| "evaluated"
	| "proposed"
	| "saved"
	| "monitoring";

export interface ProjectProgress {
	stage: ProjectProgressStage;
	label: string;
	stepIndex: number;
}

export interface ProjectMatchResult {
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

/** A benchmark's recommendation limits. Latency and per-request cost are measured in the run. */
export interface BenchmarkLimits {
	maxAvgLatencyMs?: number | null;
	maxBudget?: { perRequestUsd?: number; monthlyUsd?: number };
}
