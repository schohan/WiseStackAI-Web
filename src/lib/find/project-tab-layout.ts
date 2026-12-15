/** Full-width content inside project tabs. */
export const PROJECT_TAB_PANEL_CLASS = "w-full min-w-0";

/** Standalone app pages outside the project shell (e.g. the model registry). */
export const STANDALONE_APP_PAGE_CLASS =
	"max-w-7xl";

/** Narrow standalone flows such as upload wizards. */
export const STANDALONE_NARROW_PAGE_CLASS =
	"max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6";

export function projectTabPageClass(embedded: boolean): string {
	return embedded ? PROJECT_TAB_PANEL_CLASS : STANDALONE_APP_PAGE_CLASS;
}

export function projectTabNarrowPageClass(embedded: boolean): string {
	return embedded ? PROJECT_TAB_PANEL_CLASS : STANDALONE_NARROW_PAGE_CLASS;
}
