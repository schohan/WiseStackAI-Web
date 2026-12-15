import { FIND_ROUTES } from "./routes";

export function quickComparePromptDraftKey(projectId: string): string {
	return `wisestack:matcher-prompt-draft:${projectId}`;
}

/**
 * Accept only this project's new-match path.
 * Absolute and protocol-relative values are rejected.
 */
export function quickComparePromptReturnPath(projectId: string, raw: string | null): string | null {
	if (!raw || !projectId) return null;
	if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || raw.includes("://")) {
		return null;
	}
	const path = raw.split("?")[0]?.split("#")[0] ?? "";
	const expected = FIND_ROUTES.projectQuickCompareNew(projectId);
	return path === expected ? expected : null;
}
