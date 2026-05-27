/** Route builders for scenario workspaces — single source for hrefs. */

import type { WorkspaceListFilter } from "./workspace-stats";

export type FindHubTab = "workspaces" | "catalog";

export const FIND_ROUTES = {
	hub: "/app/workspaces",
	new: "/app/workspaces/new",
	hubWithFilter: (filter?: WorkspaceListFilter) => {
		if (!filter || filter === "in_progress") return "/app/workspaces";
		const params = new URLSearchParams({ filter });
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
	candidates: (workspaceId: string) => `/app/workspaces/${workspaceId}/candidates`,
	saved: (workspaceId: string) => `/app/workspaces/${workspaceId}/saved`,
	evaluate: (workspaceId: string, query?: Record<string, string>) => {
		const base = `/app/workspaces/${workspaceId}/evaluate`;
		if (!query || Object.keys(query).length === 0) return base;
		const params = new URLSearchParams(query);
		return `${base}?${params.toString()}`;
	},
	/** @deprecated Use `evaluate` — kept for old bookmarks pointing at /app/evaluations/new */
	evaluateLegacy: (workspaceId: string, query?: Record<string, string>) =>
		FIND_ROUTES.evaluate(workspaceId, query),
	evaluationResults: (evaluationId: string, workspaceId?: string) => {
		const base = `/app/evaluations/${evaluationId}`;
		if (!workspaceId) return base;
		return `${base}?workspaceId=${encodeURIComponent(workspaceId)}`;
	},
} as const;

export function isWorkspacesPath(pathname: string): boolean {
	return pathname === "/app/workspaces" || pathname.startsWith("/app/workspaces/");
}

/** @deprecated Use `isWorkspacesPath`. */
export function isFindModelsPath(pathname: string): boolean {
	return isWorkspacesPath(pathname) || pathname === "/app/find" || pathname.startsWith("/app/find/");
}

export function evaluationsHref(workspaceId?: string): string {
	if (!workspaceId) return "/app/evaluations";
	return `/app/evaluations?workspaceId=${encodeURIComponent(workspaceId)}`;
}

/** Open evaluations list with workspace picker to start a new run. */
export function evaluationsPickWorkspaceHref(workspaceId?: string): string {
	const params = new URLSearchParams({ pickWorkspace: "1" });
	if (workspaceId) params.set("workspaceId", workspaceId);
	return `/app/evaluations?${params.toString()}`;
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
