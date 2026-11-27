import { FIND_ROUTES } from "./routes";

export function matcherPromptDraftKey(workspaceId: string): string {
	return `wisestack:matcher-prompt-draft:${workspaceId}`;
}

/**
 * Accept only this workspace's new-match path.
 * Absolute and protocol-relative values are rejected.
 */
export function matcherPromptReturnPath(workspaceId: string, raw: string | null): string | null {
	if (!raw || !workspaceId) return null;
	if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || raw.includes("://")) {
		return null;
	}
	const path = raw.split("?")[0]?.split("#")[0] ?? "";
	const expected = FIND_ROUTES.workspaceModelMatcherNew(workspaceId);
	return path === expected ? expected : null;
}
