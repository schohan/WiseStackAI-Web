/** Route builders for scenario workspaces — single source for hrefs. */

import {
	normalizeWorkspaceListFilter,
	type LegacyWorkspaceListFilter,
	type WorkspaceListFilter,
} from "./workspace-stats";

export type FindHubTab = "workspaces" | "catalog";

/** Stages of the model-selection journey, in order. Overview sits before them. */
export const WORKSPACE_STAGES = ["overview", "prompt", "shortlist", "benchmark", "decide", "monitor"] as const;
export type WorkspaceStage = (typeof WORKSPACE_STAGES)[number];

/** Sections inside a single workspace: the stages plus settings. */
export type WorkspaceDetailTab = WorkspaceStage | "settings";

export const FIND_ROUTES = {
	hub: "/app/workspaces",
	new: "/app/workspaces/new",
	/** Top-level reusable datasets. */
	datasets: "/app/datasets",
	/** Organization prompt library. */
	prompts: "/app/prompts",
	hubWithFilter: (filter?: LegacyWorkspaceListFilter) => {
		const normalized = normalizeWorkspaceListFilter(filter);
		if (normalized === "archived") {
			const params = new URLSearchParams({ filter: "archived" });
			return `/app/workspaces?${params.toString()}`;
		}
		return "/app/workspaces";
	},
	/** Deep-link to a specific workspace selected on the master-detail hub. */
	hubWorkspace: (
		workspaceId: string,
		filter?: LegacyWorkspaceListFilter,
		tab?: WorkspaceDetailTab,
	) => {
		const params = new URLSearchParams({ workspace: workspaceId });
		const normalized = normalizeWorkspaceListFilter(filter);
		if (normalized === "archived") params.set("filter", "archived");
		if (tab && tab !== "overview") params.set("tab", tab);
		return `/app/workspaces?${params.toString()}`;
	},
	/** @deprecated Prefer `new` or `hubWithFilter`. Maps catalog → new, workspaces → hub. */
	hubTab: (tab: FindHubTab, options?: { filter?: LegacyWorkspaceListFilter }) => {
		if (tab === "catalog") {
			return FIND_ROUTES.new;
		}
		return FIND_ROUTES.hubWithFilter(options?.filter);
	},
	workspace: (workspaceId: string) => `/app/workspaces/${workspaceId}`,
	workspaceOverview: (workspaceId: string) => `/app/workspaces/${workspaceId}`,
	workspaceDetailTab: (workspaceId: string, tab: WorkspaceDetailTab) => {
		if (tab === "settings") return `/app/workspaces/${workspaceId}/settings`;
		return FIND_ROUTES.workspaceStage(workspaceId, tab);
	},
	/** A stage page. Overview is the workspace home. */
	workspaceStage: (workspaceId: string, stage: WorkspaceStage) =>
		stage === "overview" ? `/app/workspaces/${workspaceId}` : `/app/workspaces/${workspaceId}/${stage}`,
	workspacePrompt: (workspaceId: string) => `/app/workspaces/${workspaceId}/prompt`,
	workspaceDecide: (workspaceId: string) => `/app/workspaces/${workspaceId}/decide`,
	workspaceMonitor: (workspaceId: string) => `/app/workspaces/${workspaceId}/monitor`,
	/** Benchmark stage: the workspace's benchmark list. */
	workspaceBenchmarks: (workspaceId: string) =>
		`/app/workspaces/${workspaceId}/benchmark`,
	/** Shortlist stage: the workspace's Quick Compares. */
	workspaceQuickCompare: (workspaceId: string) =>
		`/app/workspaces/${workspaceId}/shortlist`,
	workspaceQuickCompareNew: (workspaceId: string, query?: Record<string, string>) => {
		const base = `/app/workspaces/${workspaceId}/shortlist/new`;
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	workspaceQuickCompareDetail: (workspaceId: string, trialId: string) =>
		`/app/workspaces/${workspaceId}/shortlist/${trialId}`,
	promptNew: (query?: Record<string, string>) => {
		const base = "/app/prompts/new";
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	prompt: (promptId: string) => `/app/prompts/${promptId}`,
	/** Library filtered to prompts saved from this workspace. */
	promptsForWorkspace: (workspaceId: string) =>
		`/app/prompts?workspace=${encodeURIComponent(workspaceId)}`,
	workspaceBenchmarkNew: (workspaceId: string, query?: Record<string, string>) => {
		const base = `/app/workspaces/${workspaceId}/benchmark/new`;
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	workspaceBenchmarkResults: (workspaceId: string, benchmarkId: string) =>
		`/app/workspaces/${workspaceId}/benchmark/${benchmarkId}`,
	/** Benchmark definition detail (job status hub). */
	workspaceBenchmarkDetail: (workspaceId: string, definitionId: string) =>
		`/app/workspaces/${workspaceId}/benchmark/${definitionId}`,
	workspaceBenchmarkRunResults: (
		workspaceId: string,
		definitionId: string,
		runId: string,
	) =>
		`/app/workspaces/${workspaceId}/benchmark/${definitionId}/runs/${runId}`,
	workspaceSettings: (workspaceId: string) => `/app/workspaces/${workspaceId}/settings`,
	benchmarkResults: (benchmarkId: string, workspaceId?: string) => {
		if (workspaceId) {
			return FIND_ROUTES.workspaceBenchmarkResults(workspaceId, benchmarkId);
		}
		return `/app/benchmarks/${benchmarkId}`;
	},
} as const;

export function isWorkspacesPath(pathname: string): boolean {
	return (
		pathname === "/app/workspaces" ||
		pathname.startsWith("/app/workspaces/") ||
		pathname.startsWith("/app/benchmarks/") ||
		pathname === "/app/find" ||
		pathname.startsWith("/app/find/")
	);
}

/** @deprecated Use `isWorkspacesPath`. */
export function isFindModelsPath(pathname: string): boolean {
	return isWorkspacesPath(pathname);
}

/** Top-level datasets path matcher (own sidebar entry). */
export function isDatasetsPath(pathname: string): boolean {
	return pathname === "/app/datasets" || pathname.startsWith("/app/datasets/");
}

/** Which workspace stage (or settings) a path belongs to. */
export function workspaceSectionFromPath(pathname: string): WorkspaceDetailTab {
	const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";
	const segment = path.match(/^\/app\/workspaces\/[^/]+\/([^/]+)/)?.[1];
	if (segment === "settings") return "settings";
	if (segment && (WORKSPACE_STAGES as readonly string[]).includes(segment)) {
		return segment as WorkspaceStage;
	}
	return "overview";
}

/** Open benchmark, open Quick Compare, or a stage list inside a workspace path. */
export function workspaceTargetFromPath(pathname: string): {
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
 * Benchmarks always live inside a workspace. With a workspace id this points at
 * the workspace's benchmarks tab; without one it falls back to the workspace hub.
 */
export function benchmarksHref(workspaceId?: string): string {
	if (workspaceId) return FIND_ROUTES.workspaceBenchmarks(workspaceId);
	return FIND_ROUTES.hub;
}

/** Saved prompts live at the top level, beside datasets and model collections. */
export function isPromptsPath(pathname: string): boolean {
	return pathname === "/app/prompts" || pathname.startsWith("/app/prompts/");
}

/** Datasets live at the top level. `returnTo` brings the user back to a workspace flow. */
export function datasetsHref(returnTo?: string): string {
	if (!returnTo) return FIND_ROUTES.datasets;
	const params = new URLSearchParams({ returnTo });
	return `${FIND_ROUTES.datasets}?${params.toString()}`;
}

/** Start a new benchmark (details → scenario → models → dataset → run). */
export function startBenchmarkHref(workspaceId: string, query?: Record<string, string>): string {
	return FIND_ROUTES.workspaceBenchmarkNew(workspaceId, query);
}

/** Resume draft/in-progress benchmark in the step-by-step wizard. */
export function resumeBenchmarkCandidatesHref(
	workspaceId: string,
	benchmarkId: string,
): string {
	return FIND_ROUTES.workspaceBenchmarkNew(workspaceId, { benchmarkId });
}

/** Map legacy `/app/find` URLs to `/app/workspaces`. */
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
		return pathname.replace(/^\/app\/find/, "/app/workspaces") + search;
	}
	return null;
}

export type { WorkspaceListFilter };
