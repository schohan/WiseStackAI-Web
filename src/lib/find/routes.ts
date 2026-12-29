/** Route builders for projects — single source for hrefs. */

import {
	normalizeProjectListFilter,
	type LegacyProjectListFilter,
	type ProjectListFilter,
} from "./project-stats";

export type FindHubTab = "projects" | "catalog";

/**
 * Pages inside a project. Overview is Model Comparison: the project's comparisons, dataset tests
 * and approvals. Prompts sit under Settings.
 */
export const PROJECT_PAGES = [
	"overview",
	"watches",
	"datasets",
	"settings",
	"prompts",
] as const;
export type ProjectDetailTab = (typeof PROJECT_PAGES)[number];

/** The project's top-level tabs, simplest first. */
export const PROJECT_SECTIONS = ["comparisons", "watches", "datasets", "settings"] as const;
export type ProjectSection = (typeof PROJECT_SECTIONS)[number];

/** Retired stage URLs (`/app/projects/<id>/<segment>`) and the page each one moved to. */
const LEGACY_PROJECT_SEGMENTS: Record<string, ProjectDetailTab> = {
	shortlist: "overview",
	prompt: "prompts",
	monitor: "watches",
	decide: "overview",
	benchmark: "overview",
};

/** Rows of Model Comparison a link can ask for: `?show=`. */
export type ProjectListView = "tests" | "awaiting";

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
	/** A page inside a project. Overview is the project home: Model Comparison. */
	projectDetailTab: (projectId: string, tab: ProjectDetailTab) =>
		tab === "overview" ? `/app/projects/${projectId}` : `/app/projects/${projectId}/${tab}`,
	/** The project's prompt library (Settings → Prompts). */
	projectPrompts: (projectId: string) => `/app/projects/${projectId}/prompts`,
	projectWatches: (projectId: string) => `/app/projects/${projectId}/watches`,
	/** Model Comparison, with only some of its rows shown. */
	projectComparisons: (projectId: string, show: ProjectListView) => `/app/projects/${projectId}?show=${show}`,
	/** The project's model comparisons (Quick Compares): the project home. */
	projectQuickCompare: (projectId: string) => `/app/projects/${projectId}`,
	projectQuickCompareNew: (projectId: string, query?: Record<string, string>) => {
		const base = `/app/projects/${projectId}/compare/new`;
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	projectQuickCompareDetail: (projectId: string, trialId: string) =>
		`/app/projects/${projectId}/compare/${trialId}`,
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
	/** "Start with a dataset": a dataset test with no comparison before it. `benchmarkId` opens one whose setup was started. */
	projectDatasetTestNew: (projectId: string, query?: Record<string, string>) => {
		const base = `/app/projects/${projectId}/compare/dataset`;
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	projectBenchmarkResults: (projectId: string, benchmarkId: string) =>
		`/app/projects/${projectId}/benchmark/${benchmarkId}`,
	/** Benchmark definition detail (job status hub). */
	projectBenchmarkDetail: (projectId: string, definitionId: string) =>
		`/app/projects/${projectId}/benchmark/${definitionId}`,
	/** Where an alert is dealt with: the project's Watches, opened at the row it is about. */
	driftAlert: (alert: { id: string; projectId?: string | null }) =>
		alert.projectId
			? `/app/projects/${alert.projectId}/watches?driftAlert=${encodeURIComponent(alert.id)}`
			: "/app/projects",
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

/** Which project tab a path belongs to. */
export function projectSectionFromPath(pathname: string): ProjectSection {
	const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";
	const segment = path.match(/^\/app\/projects\/[^/]+\/([^/]+)/)?.[1];
	if (segment === "settings" || segment === "prompts") return "settings";
	if (segment === "watches") return "watches";
	if (segment === "datasets") return "datasets";
	return "comparisons";
}

/** The dataset test or comparison open at a project path. */
export function projectTargetFromPath(pathname: string): {
	benchmarkId?: string;
	matchId?: string;
} {
	const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";
	const benchmark = path.match(/\/benchmark\/([^/]+)/);
	if (benchmark) {
		if (benchmark[1] === "new") return {};
		return { benchmarkId: benchmark[1] };
	}

	const match = path.match(/\/compare\/([^/]+)/);
	if (match) {
		if (match[1] === "new" || match[1] === "dataset") return {};
		return { matchId: match[1] };
	}
	return {};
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

/**
 * The project page a retired `/app/projects?project=<id>[&tab=<tab>]` preview link now opens, or null
 * when the query names no project. An unknown tab opens the project overview.
 */
export function legacyProjectPreviewHref(search: URLSearchParams): string | null {
	const projectId = search.get("project")?.trim();
	if (!projectId) return null;
	const id = encodeURIComponent(projectId);
	const tab = search.get("tab");
	const page = tab ? (LEGACY_PROJECT_SEGMENTS[tab] ?? tab) : null;
	return page && (PROJECT_PAGES as readonly string[]).includes(page)
		? FIND_ROUTES.projectDetailTab(id, page as ProjectDetailTab)
		: FIND_ROUTES.project(id);
}

/**
 * Where a retired stage URL now lives: `/shortlist` → the project home, `/shortlist/<id|new>` →
 * `/compare/<id|new>`, `/prompt` → `/prompts`, `/monitor` → `/watches`, `/decide` → the project home. `rest` is what followed the
 * segment; `search` is kept. Null for any other segment.
 */
export function legacyProjectStageHref(
	projectId: string,
	segment: string,
	rest = "",
	search = "",
): string | null {
	const page = LEGACY_PROJECT_SEGMENTS[segment];
	if (!page) return null;
	const id = encodeURIComponent(projectId);
	const tail = rest.replace(/^\/+|\/+$/g, "");
	const base =
		segment === "shortlist" && tail
			? `/app/projects/${id}/compare/${tail.split("/").map(encodeURIComponent).join("/")}`
			: FIND_ROUTES.projectDetailTab(id, page);
	return `${base}${search}`;
}

/**
 * Where the retired Benchmarks list and its setup wizard now live. `/benchmark` was a list of
 * benchmarks, so it opens Model Comparison on its dataset tests; `/benchmark/new` keeps its query.
 */
export function legacyBenchmarkHref(projectId: string, page: "list" | "new", search = ""): string {
	const id = encodeURIComponent(projectId);
	if (page === "new") return `${FIND_ROUTES.projectDatasetTestNew(id)}${search}`;
	return new URLSearchParams(search).get("view") === "archived"
		? `${FIND_ROUTES.project(id)}?view=archived`
		: FIND_ROUTES.projectComparisons(id, "tests");
}

/** Project sections a page can belong to, by their first path segment after the project id. */
const SECTION_OF: Record<string, string> = {
	watches: "watches",
	datasets: "datasets",
	settings: "settings",
	prompts: "prompts",
	// Retired stage URLs, redirected by legacyProjectStageHref.
	monitor: "watches",
	prompt: "prompts",
};

/**
 * The same section of another project: from `/app/projects/a/watches` to `/app/projects/b/watches`.
 * A page inside a section (a comparison, a dataset test, a prompt) maps to its list; anything else to
 * the project home.
 */
export function projectSectionHref(pathname: string, projectId: string): string {
	const segment = pathname.match(/^\/app\/projects\/[^/]+\/([^/?#]+)/)?.[1] ?? "";
	const section = SECTION_OF[segment];
	return section ? `/app/projects/${projectId}/${section}` : FIND_ROUTES.project(projectId);
}
