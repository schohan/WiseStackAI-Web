import type { ObjectId } from "mongodb";

export const DRIFT_ALERTS_COLLECTION = "driftAlerts";

export type DriftAlertType =
	| "economic"
	| "pricing"
	| "capability"
	| "deprecation"
	| "terms"
	| "workload"
	| "new_model";

export type DriftAlertStatus =
	| "new"
	| "acknowledged"
	| "dismissed"
	| "re_evaluating"
	| "resolved";

export type DriftAlertSeverity = "info" | "warning" | "critical";

export interface DriftAlertDocument {
	_id: ObjectId;
	organizationId: ObjectId;
	type: DriftAlertType;
	presetId?: ObjectId;
	currentModelId?: string;
	alternativeModelId?: string;
	severity: DriftAlertSeverity;
	status: DriftAlertStatus;
	detectedAt: Date;
	createdAt: Date;
	updatedAt: Date;
}

export interface DriftAlertSummary {
	alertId: string;
	type: DriftAlertType;
	severity: DriftAlertSeverity;
	status: DriftAlertStatus;
	presetId?: string;
	presetName?: string;
	message: string;
	detectedAt: string;
}
