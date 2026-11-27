import { FIND_ROUTES } from "../find/routes";
import type { DriftAlertSummary } from "../features/drift/workflows/watch/drift.schema";

export type DashboardNotificationType =
	| "drift"
	| "evaluation_completed"
	| "evaluation_running";

export interface DashboardNotification {
	id: string;
	type: DashboardNotificationType;
	title: string;
	message: string;
	href: string;
	severity: "info" | "warning" | "critical";
	occurredAt: string;
}

interface EvaluationNotificationSource {
	_id: { toString(): string };
	name?: string;
	status: string;
	presetId?: { toString(): string };
	completedAt?: Date;
	createdAt?: Date;
	recommendations?: {
		selectedTier?: string;
		selectedModel?: { modelName?: string; providerName?: string };
	};
}

export function buildDashboardNotifications(
	driftAlerts: DriftAlertSummary[],
	recentEvaluations: EvaluationNotificationSource[],
	limit = 12,
): DashboardNotification[] {
	const items: DashboardNotification[] = [];

	for (const alert of driftAlerts) {
		items.push({
			id: `drift:${alert.alertId}`,
			type: "drift",
			title: alert.presetName ?? "Workspace drift",
			message: alert.message,
			href: alert.presetId && alert.evaluationId
				? `${FIND_ROUTES.workspaceEvaluationDetail(alert.presetId, alert.evaluationId)}?driftAlert=${encodeURIComponent(alert.alertId)}`
				: FIND_ROUTES.hub,
			severity: alert.severity,
			occurredAt: alert.detectedAt,
		});
	}

	for (const evaluation of recentEvaluations) {
		const evaluationId = evaluation._id.toString();
		const presetId = evaluation.presetId?.toString();
		const name = evaluation.name ?? "Evaluation";
		const occurredAt =
			evaluation.completedAt?.toISOString() ??
			evaluation.createdAt?.toISOString() ??
			new Date().toISOString();

		if (evaluation.status === "running" || evaluation.status === "queued") {
			items.push({
				id: `eval-running:${evaluationId}`,
				type: "evaluation_running",
				title: name,
				message: "Evaluation is running",
				href: presetId
					? FIND_ROUTES.workspaceEvaluations(presetId)
					: FIND_ROUTES.hub,
				severity: "info",
				occurredAt,
			});
			continue;
		}

		if (evaluation.status !== "completed") continue;

		const modelName = evaluation.recommendations?.selectedModel?.modelName;
		const providerName = evaluation.recommendations?.selectedModel?.providerName;
		const tier = evaluation.recommendations?.selectedTier;
		let message = "Evaluation completed";
		if (modelName) {
			message = providerName ? `${modelName} via ${providerName}` : modelName;
		}
		if (tier) message = `${message} · ${tier}`;

		items.push({
			id: `eval-done:${evaluationId}`,
			type: "evaluation_completed",
			title: name,
			message,
			href: presetId
				? FIND_ROUTES.workspaceEvaluationResults(presetId, evaluationId)
				: FIND_ROUTES.evaluationResults(evaluationId),
			severity: "info",
			occurredAt,
		});
	}

	return items
		.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
		.slice(0, limit);
}
