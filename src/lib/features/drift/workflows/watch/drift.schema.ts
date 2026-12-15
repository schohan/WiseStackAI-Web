import type { ObjectId } from "mongodb";
import type { WorkloadScenario } from "../../../finops/workflows/portfolio/cost-projection.schema";
import type { ModelCompliance, ModelPricing } from "../../../model-registry/workflows/catalog/model-registry.schema";

export const DRIFT_ALERTS_COLLECTION = "driftAlerts";
export const DRIFT_CONFIGS_COLLECTION = "driftConfigs";
export const DRIFT_WATCH_SNAPSHOTS_COLLECTION = "driftWatchSnapshots";

export type DriftAlertType =
	| "economic"
	| "pricing"
	| "capability"
	| "deprecation"
	| "terms"
	| "new_model";

export type DriftAlertStatus =
	| "new"
	| "acknowledged"
	| "dismissed"
	| "re_evaluating"
	| "resolved";

export type DriftAlertSeverity = "info" | "warning" | "critical";

export interface DriftEligibilityEvidence {
	requirement: string;
	eligible: boolean;
	actual?: string | number | boolean | string[];
	expected?: string | number | boolean | string[];
}

export interface DriftPriceSnapshot {
	modelId: string;
	pricing: ModelPricing;
	capturedAt: Date;
	source: "model_registry";
}

export interface DriftAlertDocument {
	_id: ObjectId;
	organizationId: ObjectId;
	type: DriftAlertType;
	projectId?: ObjectId;
	/** Scenario of the watched approval (absent = General). */
	scenarioId?: string;
	currentModelId?: string;
	alternativeModelId?: string;
	benchmarkId: ObjectId;
	teamId: ObjectId;
	message: string;
	dedupeKey: string;
	priceSnapshots: {
		baseline?: DriftPriceSnapshot;
		current: DriftPriceSnapshot;
		alternative?: DriftPriceSnapshot;
	};
	workloadProfile?: {
		profileId: ObjectId;
		name: string;
		scenario: WorkloadScenario;
	};
	projectedSavings?: {
		monthlyUsd: number;
		annualUsd: number;
		percent: number;
	};
	eligibilityEvidence: DriftEligibilityEvidence[];
	compliance?: {
		before?: ModelCompliance;
		current?: ModelCompliance;
		alternative?: ModelCompliance;
	};
	confidence: number;
	dataQuality: "complete" | "partial" | "unverified";
	severity: DriftAlertSeverity;
	status: DriftAlertStatus;
	dismissReason?: string;
	acknowledgedBy?: ObjectId;
	acknowledgedAt?: Date;
	dismissedBy?: ObjectId;
	dismissedAt?: Date;
	challengerAddedBy?: ObjectId;
	challengerAddedAt?: Date;
	reBenchmarkId?: ObjectId;
	/** Scores and run cost from a functional drift eval. Present only when the alert was gated on a completed run. */
	functionalComparison?: {
		scoreTolerance: number;
		approvedModelId: string;
		challengerModelId: string;
		metrics: { name: string; approvedModel: number; challenger: number }[];
		approvedModelRunCost: number;
		challengerRunCost: number;
	};
	resolvedBy?: ObjectId;
	resolvedAt?: Date;
	detectedAt: Date;
	createdAt: Date;
	updatedAt: Date;
}

export interface DriftConfigDocument {
	_id: ObjectId;
	organizationId: ObjectId;
	enabled: boolean;
	schedule: "daily" | "weekly";
	economicSavingsThresholdPercent: number;
	/** Absolute score drop allowed versus the approved model on each metric. Default 0.02 when unset. */
	scoreTolerance?: number;
	/** Skip a functional re-run when its credit estimate is above this. Unset means no cap. */
	maxCreditsPerRun?: number;
	/**
	 * Submit canonical-dataset re-runs and publish savings alerts from those scores.
	 * Leave off while eval inference is still the mock client.
	 */
	publishFunctionalAlerts?: boolean;
	notifyInApp: boolean;
	lastScheduledScanAt?: Date;
	schedulerLeaseId?: string;
	schedulerLeaseExpiresAt?: Date;
	createdAt: Date;
	updatedAt: Date;
}

export interface DriftWatchSnapshotDocument {
	_id: ObjectId;
	organizationId: ObjectId;
	benchmarkId: ObjectId;
	modelId: string;
	pricing: ModelPricing;
	status: string;
	capabilities: string[];
	compliance: ModelCompliance;
	dataQuality: "complete" | "partial" | "unverified";
	capturedAt: Date;
	/** Eval run submitted for this watch that is not terminal yet. */
	functionalRunId?: ObjectId;
}

export interface DriftAlertSummary {
	alertId: string;
	type: DriftAlertType;
	severity: DriftAlertSeverity;
	status: DriftAlertStatus;
	benchmarkId?: string;
	projectId?: string;
	projectName?: string;
	/** Null for General or alerts stored before scenarios were recorded. */
	scenarioId?: string | null;
	message: string;
	alternativeModelId?: string;
	projectedSavings?: DriftAlertDocument["projectedSavings"];
	detectedAt: string;
}
