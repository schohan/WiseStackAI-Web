/** Route builders for the Find models journey — single source for hrefs. */

export const FIND_ROUTES = {
	hub: "/app/find",
	new: "/app/find/new",
	myScenarios: "/app/presets",
	workspace: (workspaceId: string) => `/app/find/${workspaceId}`,
	candidates: (workspaceId: string) => `/app/find/${workspaceId}/candidates`,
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
