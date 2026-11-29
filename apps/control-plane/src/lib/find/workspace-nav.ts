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
 * Stage lists under a workspace: Shortlist (Quick Compares) and Benchmark.
 * Prompts are an organization library. Settings opens from the workspace pencil.
 */
export function workspaceNavLinks(
	workspaceId: string,
	access: WorkspaceSectionAccess,
): WorkspaceNavLink[] {
	const links: WorkspaceNavLink[] = [];
	if (access.quickCompare) {
		links.push({
			id: "shortlist",
			label: "Shortlist",
			href: FIND_ROUTES.workspaceQuickCompare(workspaceId),
		});
	}
	if (access.benchmarks) {
		links.push({
			id: "benchmark",
			label: "Benchmark",
			href: FIND_ROUTES.workspaceBenchmarks(workspaceId),
		});
	}
	return links;
}

/** Where the workspace title goes: the overview, which shows locked stages with reasons. */
export function workspaceOpenHref(
	workspaceId: string,
	_access?: WorkspaceSectionAccess,
): string {
	return FIND_ROUTES.workspace(workspaceId);
}
