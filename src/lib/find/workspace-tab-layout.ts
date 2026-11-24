/** Full-width content inside workspace tabs. */
export const WORKSPACE_TAB_PANEL_CLASS = "w-full min-w-0";

/** Standalone app pages outside the workspace shell (e.g. /app/datasets). */
export const STANDALONE_APP_PAGE_CLASS =
	"max-w-7xl";

/** Narrow standalone flows such as upload wizards. */
export const STANDALONE_NARROW_PAGE_CLASS =
	"max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6";

export function workspaceTabPageClass(embedded: boolean): string {
	return embedded ? WORKSPACE_TAB_PANEL_CLASS : STANDALONE_APP_PAGE_CLASS;
}

export function workspaceTabNarrowPageClass(embedded: boolean): string {
	return embedded ? WORKSPACE_TAB_PANEL_CLASS : STANDALONE_NARROW_PAGE_CLASS;
}
