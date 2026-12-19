/** Drift alerts as the browser reads them, and the words for them. */
import type { DriftAlertStatus, DriftAlertType } from "./features/drift/workflows/watch/drift.schema";

export interface DriftAlertView {
	_id: string;
	type: DriftAlertType;
	status: DriftAlertStatus;
	message: string;
	detectedAt: string;
	benchmarkId?: string;
	quickCompareId?: string;
	alternativeModelId?: string;
	challengerAddedAt?: string;
	projectedSavings?: { monthlyUsd: number; percent: number };
	eligibilityEvidence?: { requirement: string; eligible: boolean }[];
}

const ALERT_HEADINGS: Record<DriftAlertType, string> = {
	economic: "Cheaper model found",
	pricing: "Price changed",
	capability: "Capabilities or scores changed",
	deprecation: "Model being retired",
	terms: "Compliance terms changed",
	new_model: "New models found",
	output_changed: "Answer changed",
};

export function alertHeading(type: DriftAlertType): string {
	return ALERT_HEADINGS[type] ?? "Model changed";
}

/** Nothing is left to do about it. */
export function isSettledAlert(alert: Pick<DriftAlertView, "status">): boolean {
	return alert.status === "dismissed" || alert.status === "resolved";
}

const ALERT_STATUS_LABELS: Record<DriftAlertStatus, string> = {
	new: "New",
	acknowledged: "Acknowledged",
	dismissed: "Dismissed",
	re_evaluating: "Benchmark running",
	resolved: "Resolved",
};

export function alertStatusLabel(status: DriftAlertStatus): string {
	return ALERT_STATUS_LABELS[status] ?? status;
}

/** An alert from a `?driftAlert=` link, or null when it is gone or can't be read. */
export async function fetchDriftAlert(orgId: string, alertId: string): Promise<DriftAlertView | null> {
	const res = await fetch(`/api/orgs/${orgId}/drift/alerts/${encodeURIComponent(alertId)}`).catch(() => null);
	return res?.ok ? ((await res.json()) as DriftAlertView) : null;
}
