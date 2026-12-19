/**
 * Loads the counts shown beside a project's tabs, once per project per page view.
 * Pages that already hold fresher data pass their own counts to ProjectTabs instead.
 */
import { listProjectBenchmarks } from "../features/benchmarks/ui/benchmark-api";
import { listProjectPromptWatches } from "../prompt-watch-api";
import { fetchQuickCompareSummaries } from "../quick-compare-api";
import { projectTabCounts, type ProjectTabCounts } from "./project-tab-views";

const cache = new Map<string, Promise<ProjectTabCounts>>();

export function loadProjectTabCounts(
	orgId: string,
	projectId: string,
	access: { quickCompare: boolean; benchmarks: boolean },
): Promise<ProjectTabCounts> {
	const key = `${orgId}:${projectId}:${access.quickCompare}:${access.benchmarks}`;
	let pending = cache.get(key);
	if (!pending) {
		pending = Promise.all([
			access.quickCompare ? fetchQuickCompareSummaries(orgId, [projectId]).then((s) => s[projectId]?.total ?? 0) : null,
			access.quickCompare || access.benchmarks ? listProjectPromptWatches(orgId, projectId).catch(() => null) : null,
			access.benchmarks ? listProjectBenchmarks(orgId, projectId).catch(() => null) : null,
		]).then(([comparisons, watches, benchmarks]) => projectTabCounts({
			comparisons,
			watches: access.quickCompare ? watches?.watches : null,
			benchmarks,
			approvedAlerts: access.benchmarks ? watches?.approvedAlerts : null,
		}));
		// A failed load is retried on the next page.
		pending.catch(() => cache.delete(key));
		cache.set(key, pending);
	}
	return pending;
}
