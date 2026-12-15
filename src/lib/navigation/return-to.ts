/** Safe return paths when leaving a flow to manage a project's datasets. */

const ALLOWED_RETURN_PREFIXES = [
	"/app/benchmarks",
	"/app/projects",
	"/app/find",
];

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
	if (typeof window === "undefined") return "/app/projects";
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

/** The project's datasets page, with a way back to the flow that opened it. */
export function buildDatasetsHref(options: {
	projectId: string;
	returnTo: string;
	view?: DatasetsView;
}): string {
	const params = new URLSearchParams();
	params.set("returnTo", encodeReturnTo(options.returnTo));
	if (options.view) params.set("view", options.view);
	return `/app/projects/${options.projectId}/datasets?${params.toString()}`;
}
