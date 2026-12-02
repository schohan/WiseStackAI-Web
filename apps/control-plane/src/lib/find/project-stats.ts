import type { ProjectDocument } from "../modules/projects/project.schema";
import type { Project, ProjectBenchmark } from "./types";

export interface ProjectStats {
	/** Non-archived projects. */
	total: number;
	archived: number;
	benchmarkCount: number;
}

export function formatBenchmarkCount(count: number): string {
	if (count === 0) return "No benchmarks yet";
	return `${count} benchmark${count === 1 ? "" : "s"}`;
}

export type ProjectListFilter = "active" | "archived";

/** @deprecated Legacy filter values map to active/archived. */
export type LegacyProjectListFilter =
	| ProjectListFilter
	| "all"
	| "in_progress"
	| "saved";

export function normalizeProjectListFilter(
	filter?: LegacyProjectListFilter | null,
): ProjectListFilter {
	if (filter === "archived") return "archived";
	return "active";
}

/** Archived projects are hidden from every view except the explicit "archived" filter. */
export function isArchivedProject(project: Project): boolean {
	return project.status === "archived";
}

export function projectDocumentToView(project: ProjectDocument): Project {
	return {
		_id: project._id.toString(),
		name: project.name,
		description: project.description,
		teamId: project.teamId != null ? project.teamId.toString() : null,
		visibility: project.visibility,
		createdBy: project.createdBy.toString(),
		status: project.status === "archived" ? "archived" : "active",
		createdAt: project.createdAt.toISOString(),
		updatedAt: project.updatedAt.toISOString(),
	};
}

export function toProjectViews(projects: ProjectDocument[]): Project[] {
	return projects.map(projectDocumentToView);
}

export function computeProjectStats(
	projects: Project[],
	benchmarksByProject: Record<string, ProjectBenchmark[]> = {},
): ProjectStats {
	let total = 0;
	let archived = 0;
	let benchmarkCount = 0;

	for (const project of projects) {
		if (isArchivedProject(project)) {
			archived++;
			continue;
		}
		total++;
		benchmarkCount += (benchmarksByProject[project._id] ?? []).length;
	}

	return { total, archived, benchmarkCount };
}

export function projectMatchesFilter(
	project: Project,
	filter: ProjectListFilter,
): boolean {
	if (filter === "archived") return isArchivedProject(project);
	return !isArchivedProject(project);
}

export type ProjectSortMode = "name" | "name-desc" | "recent" | "recent-asc";

export const PROJECT_SORT_STORAGE_KEY = "ws-project-sort";

export function isProjectSortMode(value: unknown): value is ProjectSortMode {
	return value === "name" || value === "name-desc" || value === "recent" || value === "recent-asc";
}

/** Projects default to alphabetical order. Recent defaults to newest first. */
export function sortProjectsForList(
	projects: Project[],
	mode: ProjectSortMode = "name",
): Project[] {
	const copy = [...projects];
	if (mode === "recent" || mode === "recent-asc") {
		const direction = mode === "recent" ? -1 : 1;
		return copy.sort(
			(a, b) =>
				direction * (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) ||
				a._id.localeCompare(b._id),
		);
	}
	const direction = mode === "name-desc" ? -1 : 1;
	return copy.sort(
		(a, b) =>
			direction * a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) ||
			a._id.localeCompare(b._id),
	);
}

export function readProjectSortMode(): ProjectSortMode {
	if (typeof localStorage === "undefined") return "name";
	try {
		const mode = localStorage.getItem(PROJECT_SORT_STORAGE_KEY);
		return isProjectSortMode(mode) ? mode : "name";
	} catch {
		return "name";
	}
}

export function writeProjectSortMode(mode: ProjectSortMode): void {
	try {
		localStorage.setItem(PROJECT_SORT_STORAGE_KEY, mode);
	} catch {
		/* private browsing */
	}
	if (typeof window !== "undefined") {
		window.dispatchEvent(new CustomEvent("ws-project-sort", { detail: mode }));
	}
}

export function formatProjectStatsSubtitle(stats: ProjectStats): string | null {
	if (stats.benchmarkCount === 0) return null;
	return formatBenchmarkCount(stats.benchmarkCount);
}

export function projectHasDriftMonitoring(benchmarks: ProjectBenchmark[] = []): boolean {
	return benchmarks.some((benchmark) => benchmark.driftWatch?.enabled);
}

export function countDriftMonitoredBenchmarks(benchmarks: ProjectBenchmark[] = []): number {
	return benchmarks.filter((benchmark) => benchmark.driftWatch?.enabled).length;
}
