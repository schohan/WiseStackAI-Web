import { FIND_ROUTES, type ProjectDetailTab } from "./routes";

/** Sections shown under a project. Home is not a destination. */
export type ProjectSectionId = Exclude<ProjectDetailTab, "overview">;

export interface ProjectSectionAccess {
	quickCompare: boolean;
	benchmarks: boolean;
}

export interface ProjectNavLink {
	id: ProjectSectionId;
	label: string;
	href: string;
}

/**
 * Stage lists under a project: Shortlist (Quick Compares) and Benchmark.
 * Prompts are an organization library. Settings opens from the project pencil.
 */
export function projectNavLinks(
	projectId: string,
	access: ProjectSectionAccess,
): ProjectNavLink[] {
	const links: ProjectNavLink[] = [];
	if (access.quickCompare) {
		links.push({
			id: "shortlist",
			label: "Shortlist",
			href: FIND_ROUTES.projectQuickCompare(projectId),
		});
	}
	if (access.benchmarks) {
		links.push({
			id: "benchmark",
			label: "Benchmark",
			href: FIND_ROUTES.projectBenchmarks(projectId),
		});
	}
	return links;
}

/** Where the project title goes: the overview, which shows locked stages with reasons. */
export function projectOpenHref(
	projectId: string,
	_access?: ProjectSectionAccess,
): string {
	return FIND_ROUTES.project(projectId);
}
