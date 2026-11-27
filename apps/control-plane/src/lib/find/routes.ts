/** Route builders for scenario workspaces — single source for hrefs. */

import {
	normalizeWorkspaceListFilter,
	type LegacyWorkspaceListFilter,
	type WorkspaceListFilter,
} from "./workspace-stats";

export type FindHubTab = "workspaces" | "catalog";

/** Sections inside a single workspace. Datasets and prompts stay at the top level. */
export type WorkspaceDetailTab =
	| "overview"
	| "evaluations"
	| "model-matcher"
	| "settings";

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
		if (tab === "overview") return FIND_ROUTES.workspaceOverview(workspaceId);
		return `/app/workspaces/${workspaceId}/${tab}`;
	},
	candidates: (workspaceId: string) => `/app/workspaces/${workspaceId}/candidates`,
	saved: (workspaceId: string) => `/app/workspaces/${workspaceId}/saved`,
	evaluate: (workspaceId: string, query?: Record<string, string>) => {
		const base = `/app/workspaces/${workspaceId}/evaluate`;
		if (!query || Object.keys(query).length === 0) return base;
		const params = new URLSearchParams(query);
		return `${base}?${params.toString()}`;
	},
	workspaceEvaluations: (workspaceId: string) =>
		`/app/workspaces/${workspaceId}/evaluations`,
	workspaceModelMatcher: (workspaceId: string) =>
		`/app/workspaces/${workspaceId}/model-matcher`,
	workspaceModelMatcherNew: (workspaceId: string, query?: Record<string, string>) => {
		const base = `/app/workspaces/${workspaceId}/model-matcher/new`;
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	workspaceModelMatcherDetail: (workspaceId: string, trialId: string) =>
		`/app/workspaces/${workspaceId}/model-matcher/${trialId}`,
	promptNew: (query?: Record<string, string>) => {
		const base = "/app/prompts/new";
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	prompt: (promptId: string) => `/app/prompts/${promptId}`,
	/** Library filtered to prompts saved from this workspace. */
	promptsForWorkspace: (workspaceId: string) =>
		`/app/prompts?workspace=${encodeURIComponent(workspaceId)}`,
	workspaceEvaluationNew: (workspaceId: string, query?: Record<string, string>) => {
		const base = `/app/workspaces/${workspaceId}/evaluations/new`;
		if (!query || Object.keys(query).length === 0) return base;
		return `${base}?${new URLSearchParams(query).toString()}`;
	},
	workspaceEvaluationCandidates: (
		workspaceId: string,
		evaluationId: string,
	) => `/app/workspaces/${workspaceId}/candidates?evaluationId=${encodeURIComponent(evaluationId)}`,
	workspaceEvaluationResults: (workspaceId: string, evaluationId: string) =>
		`/app/workspaces/${workspaceId}/evaluations/${evaluationId}`,
	/** Evaluation definition detail (job status hub). */
	workspaceEvaluationDetail: (workspaceId: string, definitionId: string) =>
		`/app/workspaces/${workspaceId}/evaluations/${definitionId}`,
	workspaceEvaluationRunResults: (
		workspaceId: string,
		definitionId: string,
		runId: string,
	) =>
		`/app/workspaces/${workspaceId}/evaluations/${definitionId}/runs/${runId}`,
	workspaceSettings: (workspaceId: string) => `/app/workspaces/${workspaceId}/settings`,
	/** @deprecated Use `evaluate` — kept for old bookmarks pointing at /app/evaluations/new */
	evaluateLegacy: (workspaceId: string, query?: Record<string, string>) =>
		FIND_ROUTES.evaluate(workspaceId, query),
	evaluationResults: (evaluationId: string, workspaceId?: string) => {
		if (workspaceId) {
			return FIND_ROUTES.workspaceEvaluationResults(workspaceId, evaluationId);
		}
		return `/app/evaluations/${evaluationId}`;
	},
} as const;

export function isWorkspacesPath(pathname: string): boolean {
	return (
		pathname === "/app/workspaces" ||
		pathname.startsWith("/app/workspaces/") ||
		pathname.startsWith("/app/evaluations/") ||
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

/**
 * Which workspace column item a path belongs to.
 * Journey steps (candidates, evaluate) stay under Evaluations.
 */
export function workspaceSectionFromPath(pathname: string): WorkspaceDetailTab {
	const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";
	if (
		/\/evaluations(\/|$)/.test(path) ||
		/\/evaluate$/.test(path) ||
		/\/candidates$/.test(path)
	) {
		return "evaluations";
	}
	if (/\/model-matcher(\/|$)/.test(path) || /\/trials(\/|$)/.test(path)) {
		return "model-matcher";
	}
	if (/\/settings(\/|$)/.test(path)) return "settings";
	return "overview";
}

/** Open evaluation, open match, or the library index inside a workspace path. */
export function workspaceTargetFromPath(pathname: string): {
	evaluationId?: string;
	matchId?: string;
	library?: "evaluations" | "model-matcher";
} {
	const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";
	const evaluation = path.match(/\/evaluations\/([^/]+)/);
	if (evaluation) {
		if (evaluation[1] === "new") return {};
		return { evaluationId: evaluation[1] };
	}
	if (/\/evaluations$/.test(path)) return { library: "evaluations" };

	const match = path.match(/\/(?:model-matcher|trials)\/([^/]+)/);
	if (match) {
		if (match[1] === "new") return {};
		return { matchId: match[1] };
	}
	if (/\/(?:model-matcher|trials)$/.test(path)) return { library: "model-matcher" };
	return {};
}

/**
 * Evaluations always live inside a workspace. With a workspace id this points at
 * the workspace's evaluations tab; without one it falls back to the workspace hub.
 */
export function evaluationsHref(workspaceId?: string): string {
	if (workspaceId) return FIND_ROUTES.workspaceEvaluations(workspaceId);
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

/** Start a new evaluation (details → scenario → models → dataset → run). */
export function startEvaluationHref(workspaceId: string, query?: Record<string, string>): string {
	return FIND_ROUTES.workspaceEvaluationNew(workspaceId, query);
}

/** Resume draft/in-progress evaluation in the step-by-step wizard. */
export function resumeEvaluationCandidatesHref(
	workspaceId: string,
	evaluationId: string,
): string {
	return FIND_ROUTES.workspaceEvaluationNew(workspaceId, { evaluationId });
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
