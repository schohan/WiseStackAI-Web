/**
 * A project's tabs, simplest first: Model Comparison, Watches, Datasets, Settings.
 * A tab the viewer cannot use stays visible with a reason, never hidden. Nothing here is a
 * required order: each tab opens on its own.
 */
import { FIND_ROUTES, type ProjectDetailTab, type ProjectSection } from "./routes";

export interface ProjectTabAccess {
	quickCompare: boolean;
	benchmarks: boolean;
}

export interface ProjectTabView {
	id: ProjectSection;
	label: string;
	href: string;
	available: boolean;
	/** Why the viewer cannot open it. */
	reason?: string;
}

export interface ProjectSubTabView {
	id: ProjectDetailTab;
	label: string;
	href: string;
}

export const NO_ACCESS_REASON = "Ask an org admin to turn this on for you.";

const SECTION_OF_PAGE: Record<ProjectDetailTab, ProjectSection> = {
	overview: "comparisons",
	watches: "watches",
	datasets: "datasets",
	settings: "settings",
	prompts: "settings",
};

export function sectionOfPage(page: ProjectDetailTab): ProjectSection {
	return SECTION_OF_PAGE[page];
}

export function buildProjectTabs(projectId: string, access: ProjectTabAccess): ProjectTabView[] {
	const gate = (available: boolean) => (available ? { available } : { available, reason: NO_ACCESS_REASON });
	return [
		{ id: "comparisons", label: "Model Comparison", href: FIND_ROUTES.project(projectId), ...gate(access.quickCompare || access.benchmarks) },
		{ id: "watches", label: "Watches", href: FIND_ROUTES.projectWatches(projectId), ...gate(access.benchmarks) },
		{ id: "datasets", label: "Datasets", href: FIND_ROUTES.projectDatasets(projectId), ...gate(access.benchmarks) },
		{ id: "settings", label: "Settings", href: FIND_ROUTES.projectSettings(projectId), available: true },
	];
}

/** The pages inside the current page's tab, or none when the tab is a single page. */
export function projectSubTabs(projectId: string, current: ProjectDetailTab): ProjectSubTabView[] {
	const section = sectionOfPage(current);
	if (section === "settings") {
		return [
			{ id: "settings", label: "General", href: FIND_ROUTES.projectSettings(projectId) },
			{ id: "prompts", label: "Prompts", href: FIND_ROUTES.projectPrompts(projectId) },
		];
	}
	return [];
}
