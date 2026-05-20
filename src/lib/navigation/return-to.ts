/** Safe return paths when leaving a flow to manage library assets (datasets, etc.). */

const ALLOWED_RETURN_PREFIXES = ["/app/evaluations/new", "/app/find/"];
// Covers /app/find/new, /app/find/[id]/candidates, /app/find/[id]/evaluate

/**
 * Validate a return path from query params (must be an in-app relative path).
 */
export function sanitizeReturnTo(raw: string | null | undefined): string | null {
	if (!raw?.trim()) return null;
	try {
		const path = decodeURIComponent(raw.trim());
		if (!path.startsWith("/app/") || path.includes("://")) return null;
		if (!ALLOWED_RETURN_PREFIXES.some((prefix) => path.startsWith(prefix))) {
			return null;
		}
		return path;
	} catch {
		return null;
	}
}

/** Current path + search, for use as returnTo when navigating away in the browser. */
export function currentReturnPath(): string {
	if (typeof window === "undefined") return "/app/evaluations/new";
	return window.location.pathname + window.location.search;
}

export function encodeReturnTo(path: string): string {
	return encodeURIComponent(path);
}

export function appendQueryParam(path: string, key: string, value: string): string {
	const [base, qs] = path.split("?");
	const params = new URLSearchParams(qs ?? "");
	params.set(key, value);
	const next = params.toString();
	return next ? `${base}?${next}` : base;
}

export type DatasetsView = "upload" | "samples";

export function buildDatasetsHref(options: {
	returnTo: string;
	view?: DatasetsView;
	teamId?: string;
}): string {
	const params = new URLSearchParams();
	params.set("returnTo", encodeReturnTo(options.returnTo));
	if (options.view) params.set("view", options.view);
	if (options.teamId) params.set("teamId", options.teamId);
	return `/app/datasets?${params.toString()}`;
}
