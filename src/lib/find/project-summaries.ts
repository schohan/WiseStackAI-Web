/**
 * Every project of a team with what the Projects page and the project switcher show for it: the
 * card view (status, next step, facts, waiting items), counted as on each project's tabs. Four
 * requests for the whole list: projects, then comparison, watch and benchmark summaries.
 */
import { loadBenchmarksForProjects } from "../features/benchmarks/ui/benchmark-api";
import { fetchPromptWatchSummaries } from "../prompt-watch-api";
import { fetchQuickCompareSummaries } from "../quick-compare-api";
import { listProjects } from "./project-api";
import { buildProjectCardView, type ProjectCardView } from "./project-card";
import type { Project, ProjectBenchmark } from "./types";

export interface ProjectSummary {
	project: Project;
	view: ProjectCardView;
}

export async function loadProjectSummaries(orgId: string, teamId: string): Promise<ProjectSummary[]> {
	const projects = await listProjects(orgId, teamId);
	const ids = projects.map((project) => project._id);
	// Each summary is optional: a feature that is off, or a failed request, leaves its counts at 0.
	const [benchmarks, comparisons, watches] = await Promise.all([
		loadBenchmarksForProjects(orgId, ids).catch((): Record<string, ProjectBenchmark[]> => ({})),
		fetchQuickCompareSummaries(orgId, ids),
		fetchPromptWatchSummaries(orgId, ids),
	]);
	return projects.map((project) => ({
		project,
		view: buildProjectCardView(
			project,
			benchmarks[project._id] ?? [],
			comparisons[project._id] ?? null,
			watches[project._id] ?? null,
		),
	}));
}

const cache = new Map<string, Promise<ProjectSummary[]>>();

/** The same, loaded once per page view (the project switcher opens and closes often). */
export function loadProjectSummariesOnce(orgId: string, teamId: string): Promise<ProjectSummary[]> {
	const key = `${orgId}:${teamId}`;
	let pending = cache.get(key);
	if (!pending) {
		pending = loadProjectSummaries(orgId, teamId);
		// A failed load is tried again the next time.
		pending.catch(() => cache.delete(key));
		cache.set(key, pending);
	}
	return pending;
}
