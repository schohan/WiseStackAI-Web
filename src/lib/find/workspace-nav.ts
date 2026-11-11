import { FIND_ROUTES, type WorkspaceDetailTab } from "./routes";

/** Sections shown under a workspace. Home is not a destination. */
export type WorkspaceSectionId = Exclude<WorkspaceDetailTab, "overview">;

export interface WorkspaceSectionAccess {
	modelMatcher: boolean;
	evaluations: boolean;
	prompts: boolean;
}

export interface WorkspaceNavLink {
	id: WorkspaceSectionId;
	label: string;
	href: string;
}

/**
 * Sections under a workspace: Model Matcher, Evaluations, and Prompts.
 * Order follows how often people start work. Settings opens from the workspace pencil.
 */
export function workspaceNavLinks(
	workspaceId: string,
	access: WorkspaceSectionAccess,
): WorkspaceNavLink[] {
	const links: WorkspaceNavLink[] = [];
	if (access.modelMatcher) {
		links.push({
			id: "model-matcher",
			label: "Model Matcher",
			href: FIND_ROUTES.workspaceModelMatcher(workspaceId),
		});
	}
	if (access.evaluations) {
		links.push({
			id: "evaluations",
			label: "Evaluations",
			href: FIND_ROUTES.workspaceEvaluations(workspaceId),
		});
	}
	if (access.prompts) {
		links.push({
			id: "prompts",
			label: "Prompts",
			href: FIND_ROUTES.workspacePrompts(workspaceId),
		});
	}
	return links;
}

/** Where the workspace title goes: the first available section, or settings when none are available. */
export function workspaceOpenHref(
	workspaceId: string,
	access: WorkspaceSectionAccess,
): string {
	return workspaceNavLinks(workspaceId, access)[0]?.href ?? FIND_ROUTES.workspaceSettings(workspaceId);
}
