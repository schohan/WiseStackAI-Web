/** Route builders for projects — single source for hrefs. */

import {
	normalizeProjectListFilter,
	type LegacyProjectListFilter,
	type ProjectListFilter,
} from "./project-stats";

export type FindHubTab = "projects" | "catalog";

/** Stages of the model-selection journey, in order. Overview sits before them. */
export const PROJECT_STAGES = ["overview", "prompt", "shortlist", "benchmark", "decide", "monitor"] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

/** Sections inside a single project: the stages plus settings. */
export type ProjectDetailTab = ProjectStage | "settings" | "datasets";

export const FIND_ROUTES = {
	hub: "/app/projects",
	new: "/app/projects/new",
	hubWithFilter: (filter?: LegacyProjectListFilter) => {
		const normalized = normalizeProjectListFilter(filter);
		if (normalized === "archived") {
			const params = new URLSearchParams({ filter: "archived" });
			return `/app/projects?${params.toString()}`;
		}
		return "/app/projects";
	},
	/** @deprecated Prefer `new` or `hubWithFilter`. Maps catalog → new, projects → hub. */
	hubTab: (tab: FindHubTab, options?: { filter?: LegacyProjectListFilter }) => {
		if (tab === "catalog") {
			return FIND_ROUTES.new;
		}
		return FIND_ROUTES.hubWithFilter(options?.filter);
	},
	project: (projectId: string) => `/app/projects/${projectId}`,
	projectOverview: (projectId: string) => `/app/projects/${projectId}`,
	projectDetailTab: (projectId: string, tab: ProjectDetailTab) => {
		if (tab === "settings") return `/app/projects/${projectId}/settings`;
		if (tab === "datasets") return `/app/projects/${projectId}/datasets`;
		return FIND_ROUTES.projectStage(projectId, tab);
	},
	/** A stage page. Overview is the project home. */
	projectStage: (projectId: string, stage: ProjectStage) =>
		stage === "overview" ? `/app/projects/${projectId}` : `/app/projects/${projectId}/${stage}`,
	projectPrompt: (projectId: string) => `/app/projects/${projectId}/prompt`,
	projectDecide: (projectId: string) => `/app/projects/${projectId}/decide`,
	projectMonitor: (projectId: string) => `/app/projects/${projectId}/monitor`,
	/** Benchmark stage: the project's benchmark list. */
	projectBenchmarks: (projectId: string) =>
		`/app/projects/${projectId}/benchmark`,
	/** Shortlist stage: the project's Quick Compares. */
	projectQuickCompare: (projectId: string) =>
		`/app/projects/${projectId}/shortlist`,
	projectQuickCompareNew: (projectId: string, query?: Record<string, string>) => {
		const base = `/app/projects/${projectId}/shortlist/new`;
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	projectQuickCompareDetail: (projectId: string, trialId: string) =>
		`/app/projects/${projectId}/shortlist/${trialId}`,
	/** The project's datasets. Datasets belong to one project. */
	projectDatasets: (projectId: string, query?: Record<string, string>) => {
		const base = `/app/projects/${projectId}/datasets`;
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	/** New prompt in a project. `returnTo` brings the user back to the flow that opened it. */
	promptNew: (projectId: string, query?: Record<string, string>) => {
		const base = `/app/projects/${projectId}/prompts/new`;
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	prompt: (projectId: string, promptId: string) => `/app/projects/${projectId}/prompts/${promptId}`,
	projectBenchmarkNew: (projectId: string, query?: Record<string, string>) => {
		const base = `/app/projects/${projectId}/benchmark/new`;
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	projectBenchmarkResults: (projectId: string, benchmarkId: string) =>
		`/app/projects/${projectId}/benchmark/${benchmarkId}`,
	/** Benchmark definition detail (job status hub). */
	projectBenchmarkDetail: (projectId: string, definitionId: string) =>
		`/app/projects/${projectId}/benchmark/${definitionId}`,
	projectBenchmarkRunResults: (
		projectId: string,
		definitionId: string,
		runId: string,
	) =>
		`/app/projects/${projectId}/benchmark/${definitionId}/runs/${runId}`,
	projectSettings: (projectId: string) => `/app/projects/${projectId}/settings`,
	benchmarkResults: (benchmarkId: string, projectId?: string) => {
		if (projectId) {
			return FIND_ROUTES.projectBenchmarkResults(projectId, benchmarkId);
		}
		return `/app/benchmarks/${benchmarkId}`;
	},
} as const;

export function isProjectsPath(pathname: string): boolean {
	return (
		pathname === "/app/projects" ||
		pathname.startsWith("/app/projects/") ||
		pathname.startsWith("/app/benchmarks/") ||
		pathname === "/app/find" ||
		pathname.startsWith("/app/find/")
	);
}

/** @deprecated Use `isProjectsPath`. */
export function isFindModelsPath(pathname: string): boolean {
	return isProjectsPath(pathname);
}

/** Which project stage (or settings) a path belongs to. */
export function projectSectionFromPath(pathname: string): ProjectDetailTab {
	const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";
	const segment = path.match(/^\/app\/projects\/[^/]+\/([^/]+)/)?.[1];
	if (segment === "settings") return "settings";
	if (segment === "datasets") return "datasets";
	// Prompt editor pages sit under the Prompt stage.
	if (segment === "prompts") return "prompt";
	if (segment && (PROJECT_STAGES as readonly string[]).includes(segment)) {
		return segment as ProjectStage;
	}
	return "overview";
}

/** Open benchmark, open Quick Compare, or a stage list inside a project path. */
export function projectTargetFromPath(pathname: string): {
	benchmarkId?: string;
	matchId?: string;
	library?: "benchmark" | "shortlist";
} {
	const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";
	const benchmark = path.match(/\/benchmark\/([^/]+)/);
	if (benchmark) {
		if (benchmark[1] === "new") return {};
		return { benchmarkId: benchmark[1] };
	}
	if (/\/benchmark$/.test(path)) return { library: "benchmark" };

	const match = path.match(/\/shortlist\/([^/]+)/);
	if (match) {
		if (match[1] === "new") return {};
		return { matchId: match[1] };
	}
	if (/\/shortlist$/.test(path)) return { library: "shortlist" };
	return {};
}

/**
 * Benchmarks always live inside a project. With a project id this points at
 * the project's benchmarks tab; without one it falls back to the project hub.
 */
export function benchmarksHref(projectId?: string): string {
	if (projectId) return FIND_ROUTES.projectBenchmarks(projectId);
	return FIND_ROUTES.hub;
}

/** Start a new benchmark (details → scenario → models → dataset → run). */
export function startBenchmarkHref(projectId: string, query?: Record<string, string>): string {
	return FIND_ROUTES.projectBenchmarkNew(projectId, query);
}

/** Resume draft/in-progress benchmark in the step-by-step wizard. */
export function resumeBenchmarkCandidatesHref(
	projectId: string,
	benchmarkId: string,
): string {
	return FIND_ROUTES.projectBenchmarkNew(projectId, { benchmarkId });
}

/** Map legacy `/app/find` URLs to `/app/projects`. */
export function migrateFindPath(pathname: string, search = ""): string | null {
	if (pathname === "/app/find" || pathname === "/app/find/") {
		const params = new URLSearchParams(search);
		if (params.get("tab") === "catalog") {
			params.delete("tab");
			const scenarioId = params.get("scenarioId");
			const next = new URLSearchParams();
			if (scenarioId) next.set("scenarioId", scenarioId);
			const qs = next.toString();
			return qs ? `${FIND_ROUTES.new}?${qs}` : FIND_ROUTES.new;
		}
		params.delete("tab");
		const qs = params.toString();
		return qs ? `${FIND_ROUTES.hub}?${qs}` : FIND_ROUTES.hub;
	}
	if (pathname.startsWith("/app/find/")) {
		return pathname.replace(/^\/app\/find/, "/app/projects") + search;
	}
	return null;
}

export type { ProjectListFilter };

const PROJECT_DETAIL_TABS: readonly string[] = [...PROJECT_STAGES, "settings", "datasets"];

/**
 * The project page a retired `/app/projects?project=<id>[&tab=<tab>]` preview link now opens, or null
 * when the query names no project. An unknown tab opens the project overview.
 */
export function legacyProjectPreviewHref(search: URLSearchParams): string | null {
	const projectId = search.get("project")?.trim();
	if (!projectId) return null;
	const id = encodeURIComponent(projectId);
	const tab = search.get("tab");
	return tab && PROJECT_DETAIL_TABS.includes(tab)
		? FIND_ROUTES.projectDetailTab(id, tab as ProjectDetailTab)
		: FIND_ROUTES.project(id);
}
