/**
 * The counts beside a project's tabs, read on the server so they arrive with the page and the
 * labels never move. A page that holds fresher data passes its own counts to ProjectTabs.
 */
import { ObjectId, type Db } from "mongodb";
import { benchmarkRecordToProjectBenchmark } from "../features/benchmarks/ui/benchmark-mapper";
import { BenchmarkService } from "../features/benchmarks/workflows/runs/benchmark.service";
import { toCustomerBenchmark } from "../features/benchmarks/workflows/runs/benchmark-customer";
import { serializePromptWatch } from "../features/drift/workflows/prompt-check/prompt-watch-http";
import { PromptWatchService } from "../features/drift/workflows/prompt-check/prompt-watch.service";
import { getDriftAccess } from "../features/drift/workflows/watch/drift-access";
import { DriftRepository } from "../features/drift/workflows/watch/drift.repository";
import { QuickCompareService } from "../features/quick-compare/workflows/quick-compare/quick-compare.service";
import { hasPermission, type PermissionContext } from "../permissions";
import type { DriftAlertView } from "../drift-alerts";
import type { PromptWatchView } from "../prompt-watch-api";
import type { ProjectBenchmark } from "./types";
import { testsWithoutComparison } from "./comparison-list";
import { projectTabCounts, type ProjectTabCounts } from "./project-tab-views";
import { logger } from "../shared/logger";

/** As the browser would receive it: ids and dates as strings. */
const asJson = <T>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

async function loadComparisons(db: Db, orgId: ObjectId, projectId: ObjectId): Promise<{ active: number; ids: Set<string> }> {
	return new QuickCompareService(db, orgId).listProjectIds(projectId);
}

async function loadBenchmarks(db: Db, orgId: ObjectId, projectId: ObjectId): Promise<ProjectBenchmark[]> {
	const grouped = await new BenchmarkService(db, orgId).listDefinitionsWithRuns(projectId, { archived: false });
	return grouped.map(({ definition, runs }) => benchmarkRecordToProjectBenchmark(asJson({
		...toCustomerBenchmark(definition),
		runs: runs.map((run) => toCustomerBenchmark(run)),
	})));
}

async function loadWatches(db: Db, orgId: ObjectId, projectId: ObjectId) {
	if (!(await getDriftAccess(db, orgId)).featureEnabled) return null;
	const service = new PromptWatchService(db, orgId);
	const [watches, approvedAlerts] = await Promise.all([
		service.listByProject(projectId),
		new DriftRepository(db, orgId).openBenchmarkAlerts(projectId),
	]);
	const alerts = await service.openAlerts(watches.map((watch) => watch._id));
	return {
		watches: asJson<PromptWatchView[]>(watches.map((watch) => serializePromptWatch(watch, alerts.get(watch._id.toString())))),
		approvedAlerts: asJson<DriftAlertView[]>(approvedAlerts),
	};
}

/** Call only for a project the viewer can open. A count that fails to load is left out; the page still opens. */
export async function loadProjectTabCounts(
	db: Db,
	orgId: ObjectId,
	projectId: string,
	permissions: PermissionContext,
	access: { showQuickCompare: boolean; showBenchmarks: boolean },
): Promise<ProjectTabCounts> {
	const project = new ObjectId(projectId);
	const orNull = <T>(load: Promise<T>) => load.catch((error: unknown) => {
		logger.error({ err: error }, "Project tab count failed to load");
		return null;
	});
	const canViewWatches = (access.showQuickCompare || access.showBenchmarks) && hasPermission(permissions, "drift.view");
	const [comparisons, watches, benchmarks] = await Promise.all([
		access.showQuickCompare ? orNull(loadComparisons(db, orgId, project)) : null,
		canViewWatches ? orNull(loadWatches(db, orgId, project)) : null,
		access.showBenchmarks ? orNull(loadBenchmarks(db, orgId, project)) : null,
	]);
	return projectTabCounts({
		// The same rows the page lists. One part that failed to load would make a wrong total.
		comparisons: (access.showQuickCompare && !comparisons) || (access.showBenchmarks && !benchmarks)
			? null
			: (comparisons?.active ?? 0) + testsWithoutComparison(benchmarks ?? [], comparisons?.ids).length,
		watches: access.showQuickCompare ? watches?.watches : null,
		benchmarks,
		approvedAlerts: access.showBenchmarks ? watches?.approvedAlerts : null,
	});
}
