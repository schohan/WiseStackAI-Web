/** Route builders for the Find models journey — single source for hrefs. */

import type { WorkspaceListFilter } from "./workspace-stats";

export type FindHubTab = "workspaces" | "catalog";

export const FIND_ROUTES = {
	hub: "/app/find",
	hubTab: (tab: FindHubTab, options?: { filter?: WorkspaceListFilter }) => {
		const params = new URLSearchParams({ tab });
		if (options?.filter) params.set("filter", options.filter);
		return `/app/find?${params.toString()}`;
	},
	/** @deprecated Use hubTab("catalog") — /app/find/new redirects */
	new: "/app/find/new",
	workspace: (workspaceId: string) => `/app/find/${workspaceId}`,
	candidates: (workspaceId: string) => `/app/find/${workspaceId}/candidates`,
	saved: (workspaceId: string) => `/app/find/${workspaceId}/saved`,
	evaluate: (workspaceId: string, query?: Record<string, string>) => {
		const base = `/app/find/${workspaceId}/evaluate`;
		if (!query || Object.keys(query).length === 0) return base;
		const params = new URLSearchParams(query);
		return `${base}?${params.toString()}`;
	},
	evaluateLegacy: (workspaceId: string, query?: Record<string, string>) => {
		const base = `/app/evaluations/new`;
		const params = new URLSearchParams({ presetId: workspaceId, ...query });
		return `${base}?${params.toString()}`;
	},
	evaluationResults: (evaluationId: string, workspaceId?: string) => {
		const base = `/app/evaluations/${evaluationId}`;
		if (!workspaceId) return base;
		return `${base}?workspaceId=${encodeURIComponent(workspaceId)}`;
	},
} as const;

export function isFindModelsPath(pathname: string): boolean {
	return pathname === "/app/find" || pathname.startsWith("/app/find/");
}

export function evaluationsHref(workspaceId?: string): string {
	if (!workspaceId) return "/app/evaluations";
	return `/app/evaluations?workspaceId=${encodeURIComponent(workspaceId)}`;
}
