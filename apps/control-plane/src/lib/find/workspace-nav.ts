import { FIND_ROUTES, type WorkspaceDetailTab } from "./routes";

/** Sections shown under a workspace. Home is not a destination. */
export type WorkspaceSectionId = Exclude<WorkspaceDetailTab, "overview">;

export interface WorkspaceSectionAccess {
	quickCompare: boolean;
	benchmarks: boolean;
}

export interface WorkspaceNavLink {
	id: WorkspaceSectionId;
	label: string;
	href: string;
}

/**
 * Sections under a workspace: Quick Compares and Benchmarks.
 * Prompts are an organization library. Settings opens from the workspace pencil.
 */
export function workspaceNavLinks(
	workspaceId: string,
	access: WorkspaceSectionAccess,
): WorkspaceNavLink[] {
	const links: WorkspaceNavLink[] = [];
	if (access.quickCompare) {
		links.push({
			id: "quick-compare",
			label: "Quick Compares",
			href: FIND_ROUTES.workspaceQuickCompare(workspaceId),
		});
	}
	if (access.benchmarks) {
		links.push({
			id: "benchmarks",
			label: "Benchmarks",
			href: FIND_ROUTES.workspaceBenchmarks(workspaceId),
		});
	}
	return links;
}

/** Where the workspace title goes: every item in the workspace, or settings when none can be opened. */
export function workspaceOpenHref(
	workspaceId: string,
	access: WorkspaceSectionAccess,
): string {
	if (access.quickCompare || access.benchmarks) return FIND_ROUTES.workspace(workspaceId);
	return FIND_ROUTES.workspaceSettings(workspaceId);
}
