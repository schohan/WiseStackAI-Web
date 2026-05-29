/** Route builders for scenario workspaces — single source for hrefs. */

import type { WorkspaceListFilter } from "./workspace-stats";

export type FindHubTab = "workspaces" | "catalog";

export type WorkspaceHubLibraryTab = "workspaces" | "evaluations" | "datasets" | "decisions";

export type WorkspaceDetailTab = "overview" | "evaluations" | "datasets" | "decisions";

export const FIND_ROUTES = {
	hub: "/app/workspaces",
	new: "/app/workspaces/new",
	hubWithFilter: (filter?: WorkspaceListFilter) => {
		if (!filter || filter === "in_progress") return "/app/workspaces";
		const params = new URLSearchParams({ filter });
		return `/app/workspaces?${params.toString()}`;
	},
	hubLibraryTab: (tab: WorkspaceHubLibraryTab, query?: Record<string, string>) => {
		if (tab === "workspaces") return FIND_ROUTES.hub;
		const params = new URLSearchParams({ tab });
		if (query) {
			for (const [key, value] of Object.entries(query)) {
				if (value) params.set(key, value);
			}
		}
		return `/app/workspaces?${params.toString()}`;
	},
	/** @deprecated Prefer `new` or `hubWithFilter`. Maps catalog → new, workspaces → hub. */
	hubTab: (tab: FindHubTab, options?: { filter?: WorkspaceListFilter }) => {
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
	workspaceEvaluationResults: (workspaceId: string, evaluationId: string) =>
		`/app/workspaces/${workspaceId}/evaluations/${evaluationId}`,
	workspaceDatasets: (workspaceId: string) => `/app/workspaces/${workspaceId}/datasets`,
	workspaceDecisions: (workspaceId: string) => `/app/workspaces/${workspaceId}/decisions`,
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
		pathname === "/app/datasets" ||
		pathname === "/app/evaluations" ||
		pathname.startsWith("/app/evaluations/") ||
		pathname === "/app/decisions"
	);
}

/** @deprecated Use `isWorkspacesPath`. */
export function isFindModelsPath(pathname: string): boolean {
	return isWorkspacesPath(pathname) || pathname === "/app/find" || pathname.startsWith("/app/find/");
}

export function parseWorkspaceHubTab(search: string): WorkspaceHubLibraryTab {
	const tab = new URLSearchParams(search).get("tab");
	if (tab === "evaluations" || tab === "datasets" || tab === "decisions") return tab;
	return "workspaces";
}

export function evaluationsHref(workspaceId?: string): string {
	if (workspaceId) return FIND_ROUTES.workspaceEvaluations(workspaceId);
	return FIND_ROUTES.hubLibraryTab("evaluations");
}

export function datasetsHref(workspaceId?: string): string {
	if (workspaceId) return FIND_ROUTES.workspaceDatasets(workspaceId);
	return FIND_ROUTES.hubLibraryTab("datasets");
}

export function decisionsHref(workspaceId?: string): string {
	if (workspaceId) return FIND_ROUTES.workspaceDecisions(workspaceId);
	return FIND_ROUTES.hubLibraryTab("decisions");
}

/** Open evaluations list with workspace picker to start a new run. */
export function evaluationsPickWorkspaceHref(workspaceId?: string): string {
	const params = new URLSearchParams({ pickWorkspace: "1" });
	if (workspaceId) params.set("workspaceId", workspaceId);
	return `${FIND_ROUTES.hubLibraryTab("evaluations")}?${params.toString()}`;
}

/** Start or resume evaluation inside a workspace (preferred entry). */
export function startEvaluationHref(workspaceId: string, query?: Record<string, string>): string {
	return FIND_ROUTES.evaluate(workspaceId, query);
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

/** Map legacy library URLs into workspaces hub tabs. */
export function migrateLibraryPath(pathname: string, search = ""): string | null {
	if (pathname === "/app/datasets" || pathname === "/app/datasets/") {
		const params = new URLSearchParams(search);
		params.set("tab", "datasets");
		return `/app/workspaces?${params.toString()}`;
	}
	if (pathname === "/app/evaluations" || pathname === "/app/evaluations/") {
		const params = new URLSearchParams(search);
		params.set("tab", "evaluations");
		return `/app/workspaces?${params.toString()}`;
	}
	if (pathname === "/app/decisions" || pathname === "/app/decisions/") {
		const params = new URLSearchParams(search);
		params.set("tab", "decisions");
		return `/app/workspaces?${params.toString()}`;
	}
	return null;
}
