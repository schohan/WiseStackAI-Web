import { FIND_ROUTES } from "../find/routes";
import { scenarioLabel } from "../find/scenario-label";
import type { DriftAlertSummary } from "../features/drift/workflows/watch/drift.schema";

export type DashboardNotificationType =
	| "drift"
	| "benchmark_completed"
	| "benchmark_running";

export interface DashboardNotification {
	id: string;
	type: DashboardNotificationType;
	title: string;
	message: string;
	href: string;
	severity: "info" | "warning" | "critical";
	occurredAt: string;
}

interface BenchmarkNotificationSource {
	_id: { toString(): string };
	name?: string;
	status: string;
	projectId?: { toString(): string };
	/** Set on run records ("kind: run"): the benchmark the run belongs to. */
	definitionId?: { toString(): string };
	completedAt?: Date;
	createdAt?: Date;
	recommendations?: {
		selectedTier?: string;
		selectedModel?: { modelName?: string; providerName?: string };
	};
}

export function buildDashboardNotifications(
	driftAlerts: DriftAlertSummary[],
	recentBenchmarks: BenchmarkNotificationSource[],
	limit = 12,
): DashboardNotification[] {
	const items: DashboardNotification[] = [];

	for (const alert of driftAlerts) {
		items.push({
			id: `drift:${alert.alertId}`,
			type: "drift",
			title: driftAlertTitle(alert),
			message: alert.message,
			// A model choice watch has no benchmark: its alerts are reviewed on the project's Watches.
			href: alert.projectId && alert.benchmarkId
				? `${FIND_ROUTES.projectBenchmarkDetail(alert.projectId, alert.benchmarkId)}?driftAlert=${encodeURIComponent(alert.alertId)}`
				: alert.projectId
					? FIND_ROUTES.projectWatches(alert.projectId)
					: FIND_ROUTES.hub,
			severity: alert.severity,
			occurredAt: alert.detectedAt,
		});
	}

	for (const benchmark of recentBenchmarks) {
		const benchmarkId = benchmark._id.toString();
		const projectId = benchmark.projectId?.toString();
		const name = benchmark.name ?? "Benchmark";
		const occurredAt =
			benchmark.completedAt?.toISOString() ??
			benchmark.createdAt?.toISOString() ??
			new Date().toISOString();

		if (benchmark.status === "running" || benchmark.status === "queued") {
			items.push({
				id: `eval-running:${benchmarkId}`,
				type: "benchmark_running",
				title: name,
				message: "Benchmark is running",
				href: projectId
					? FIND_ROUTES.projectBenchmarks(projectId)
					: FIND_ROUTES.hub,
				severity: "info",
				occurredAt,
			});
			continue;
		}

		if (benchmark.status !== "completed") continue;

		const modelName = benchmark.recommendations?.selectedModel?.modelName;
		const providerName = benchmark.recommendations?.selectedModel?.providerName;
		const tier = benchmark.recommendations?.selectedTier;
		let message = "Benchmark completed";
		if (modelName) {
			message = providerName ? `${modelName} via ${providerName}` : modelName;
		}
		if (tier) message = `${message} · ${tier}`;

		items.push({
			id: `eval-done:${benchmarkId}`,
			type: "benchmark_completed",
			title: name,
			message,
			// A run record opens its own results; a benchmark opens its page.
			href: projectId && benchmark.definitionId
				? FIND_ROUTES.projectBenchmarkRunResults(projectId, benchmark.definitionId.toString(), benchmarkId)
				: projectId
					? FIND_ROUTES.projectBenchmarkResults(projectId, benchmarkId)
					: FIND_ROUTES.benchmarkResults(benchmarkId),
			severity: "info",
			occurredAt,
		});
	}

	return items
		.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
		.slice(0, limit);
}

/** "<project> · <scenario>", so the alert says which approval it is about. */
export function driftAlertTitle(alert: Pick<DriftAlertSummary, "projectName" | "scenarioId">): string {
	const project = alert.projectName ?? "Project drift";
	return alert.scenarioId ? `${project} · ${scenarioLabel(alert.scenarioId)}` : project;
}
